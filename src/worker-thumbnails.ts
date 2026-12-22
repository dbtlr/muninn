import { isSafeId } from './data/safe-id.js';
import {
  BrowserQuotaError,
  createBrowserRenderingRenderer,
  RenderUnavailableError,
} from './thumbnails/browser-rendering-renderer.js';
import { canCapture } from './thumbnails/capture.js';
import { currentLookVersion, needsDrawing } from './thumbnails/look.js';
import { storePreview } from './thumbnails/store-preview.js';
import type { ThumbnailRenderer } from './thumbnails/types.js';
import type { WorkerEnv, WorkerServices } from './worker-services.js';

export type PreviewBatch = {
  messages: readonly { body: unknown; ack: () => void; retry: () => void }[];
};

// Counts a failure or decline so later scans and queued copies wait before
// opening another page. Removal clears the record before or after this write,
// so check again afterwards and drop a record left for a removed artifact.
// A record that cannot be written is reported. The next scan tries again.
async function recordFailure(id: string, services: WorkerServices): Promise<void> {
  const { artifacts, previewFailures } = services;
  try {
    const { retryAt } = await previewFailures.record(id);
    if ((await artifacts.findArtifact(id)) === null) {
      await previewFailures.clear(id);
      return;
    }
    console.error(`Preview rendering failed for ${id}. Next try after ${retryAt.toISOString()}.`);
  } catch {
    console.error(`Preview rendering failed for ${id}. Could not record the failure.`);
  }
}

// The queue carries only IDs. A delayed job gets a fresh, single-artifact
// read at render time. Do not log browser errors containing the signed URL.
async function renderOne(
  id: string,
  services: WorkerServices,
  renderer: ThumbnailRenderer,
): Promise<void> {
  const { artifacts, auth, previewFailures, publicBaseUrl, thumbnails } = services;
  const artifact = await artifacts.findArtifact(id);
  if (
    artifact === null ||
    !canCapture(artifact) ||
    !needsDrawing(await thumbnails.lookVersion(id), artifact.mediaType)
  ) {
    return;
  }
  // A copy queued before an earlier failure, or by an upload, waits as well.
  if (await previewFailures.isWaiting(id)) {
    return;
  }
  const url = publicBaseUrl + (await auth.artifactUrls.signedPath(id));
  let bytes;
  try {
    bytes = await renderer.render({ id, mediaType: artifact.mediaType, url });
  } catch (error) {
    if (error instanceof RenderUnavailableError) {
      throw error;
    }
    await recordFailure(id, services);
    return;
  }
  if (bytes === null) {
    await recordFailure(id, services);
    return;
  }
  await storePreview(id, bytes, artifacts.findArtifact, thumbnails);
  await previewFailures.clear(id);
}

// One serial consumer shares a connection across a batch. A transient
// failure retries that message alone. Successful siblings stay acknowledged.
export async function renderBatch(
  batch: PreviewBatch,
  env: WorkerEnv,
  services: WorkerServices,
): Promise<void> {
  // The scheduled scan recovers these files after the UTC reset. Acknowledge
  // queued copies without starting Playwright or spending more queue reads.
  if (await services.previewFailures.isBrowserPaused()) {
    for (const message of batch.messages) {
      message.ack();
    }
    return;
  }
  const { acquire, connect } = await import('@cloudflare/playwright');
  const renderer = createBrowserRenderingRenderer({
    api: { acquire, connect },
    binding: env.BROWSER,
    publicBaseUrl: services.publicBaseUrl,
    report: () => console.warn('Browser Rendering could not reconnect. Opening a new session.'),
  });
  try {
    let paused = false;
    for (const message of batch.messages) {
      const id = message.body;
      if (paused || typeof id !== 'string' || !isSafeId(id)) {
        message.ack();
        continue;
      }
      try {
        // oxlint-disable-next-line no-await-in-loop -- one page at a time on this browser
        await renderOne(id, services, renderer);
      } catch (error) {
        if (!(error instanceof BrowserQuotaError)) {
          console.warn(`Preview unavailable for ${id}. Retrying.`);
          message.retry();
          continue;
        }
        paused = true;
        console.warn('Daily browser time exhausted. Deferring previews until midnight UTC.');
        try {
          // oxlint-disable-next-line no-await-in-loop -- persist once before acknowledging the batch
          await services.previewFailures.pauseBrowser(error.attemptedAt);
        } catch {
          console.error('Could not save the browser pause. The next batch will try again.');
        }
      }
      message.ack();
    }
  } finally {
    await renderer.close();
  }
}

// Queues each preview that is missing or drawn with another look version
// (see look.ts). Cloudflare Queues accepts up to 100 messages per sendBatch.
// The consumer checks again because an upload may already have queued the
// same ID. A preview that failed recently waits out its backoff instead of
// being sent.
export async function backfillPreviews(
  services: WorkerServices,
  queue: WorkerEnv['MUNINN_THUMBNAILS'],
): Promise<void> {
  if (await services.previewFailures.isBrowserPaused()) {
    return;
  }
  const artifacts = await services.artifacts.listArtifacts();
  const outdated = await services.thumbnails.outdated(
    new Map(
      artifacts
        .filter(canCapture)
        .map(({ id, mediaType }) => [id, currentLookVersion(mediaType)] as const),
    ),
  );
  const waiting = await services.previewFailures.waiting();
  const ids = outdated.filter((id) => !waiting.has(id));
  const limit = 100;
  for (let index = 0; index < ids.length; index += limit) {
    // oxlint-disable-next-line no-await-in-loop -- bound outstanding sends during a large backfill
    await queue.sendBatch(ids.slice(index, index + limit).map((body) => ({ body })));
  }
}
