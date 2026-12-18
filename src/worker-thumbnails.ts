import { isSafeId } from './data/safe-id.js';
import {
  createBrowserRenderingRenderer,
  RenderUnavailableError,
} from './thumbnails/browser-rendering-renderer.js';
import { canCapture } from './thumbnails/capture.js';
import { storePreview } from './thumbnails/store-preview.js';
import type { ThumbnailRenderer } from './thumbnails/types.js';
import type { WorkerEnv, WorkerServices } from './worker-services.js';

export type PreviewBatch = {
  messages: readonly { body: unknown; ack: () => void; retry: () => void }[];
};

// The queue carries only IDs. A delayed job gets a fresh, single-artifact
// read at render time. Do not log browser errors containing the signed URL.
async function renderOne(
  id: string,
  services: WorkerServices,
  renderer: ThumbnailRenderer,
): Promise<void> {
  const { artifacts, auth, publicBaseUrl, thumbnails } = services;
  const artifact = await artifacts.findArtifact(id);
  if (artifact === null || !canCapture(artifact) || (await thumbnails.has(id))) {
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
    console.error(`Preview rendering failed for ${id}.`);
    return;
  }
  await storePreview(id, bytes, artifacts.findArtifact, thumbnails);
}

// One serial consumer shares a connection across a batch. A transient
// failure retries that message alone. Successful siblings stay acknowledged.
export async function renderBatch(
  batch: PreviewBatch,
  env: WorkerEnv,
  services: WorkerServices,
): Promise<void> {
  const { acquire, connect } = await import('@cloudflare/playwright');
  const renderer = createBrowserRenderingRenderer({
    api: { acquire, connect },
    binding: env.BROWSER,
    publicBaseUrl: services.publicBaseUrl,
    report: () => console.warn('Browser Rendering could not reconnect. Opening a new session.'),
  });
  try {
    for (const message of batch.messages) {
      const id = message.body;
      if (typeof id === 'string' && isSafeId(id)) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- one page at a time on this browser
          await renderOne(id, services, renderer);
        } catch {
          console.warn(`Preview unavailable for ${id}. Retrying.`);
          message.retry();
          continue;
        }
      }
      message.ack();
    }
  } finally {
    await renderer.close();
  }
}

// Cloudflare Queues accepts up to 100 messages per sendBatch. The consumer
// checks again because an upload may already have queued the same ID.
export async function backfillPreviews(
  services: WorkerServices,
  queue: WorkerEnv['MUNINN_THUMBNAILS'],
): Promise<void> {
  const artifacts = await services.artifacts.listArtifacts();
  const ids = await services.thumbnails.missing(artifacts.filter(canCapture).map(({ id }) => id));
  const limit = 100;
  for (let index = 0; index < ids.length; index += limit) {
    // oxlint-disable-next-line no-await-in-loop -- bound outstanding sends during a large backfill
    await queue.sendBatch(ids.slice(index, index + limit).map((body) => ({ body })));
  }
}
