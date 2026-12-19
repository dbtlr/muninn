import type { Artifact } from '../artifacts/types.js';
import { needsDrawing } from './look.js';
import { storePreview } from './store-preview.js';
import type { ThumbnailRenderer, ThumbnailStore } from './types.js';

export type ThumbnailQueue = {
  // Queue every artifact whose stored preview is missing or was drawn with
  // another look version (boot-time catch-up, see look.ts).
  // Resolves once they are queued, not rendered; rejects if the store
  // cannot say which previews exist.
  backfill: (artifacts: Artifact[]) => Promise<void>;
  // Queue one artifact for rendering. Never throws and never blocks the
  // caller: a create returns as soon as the metadata is written.
  enqueue: (id: string) => void;
  // Resolves once nothing is rendering and nothing is waiting. For tests and
  // graceful shutdown; a queue that has not started resolves immediately.
  idle: () => Promise<void>;
  // Rendering needs the server's own address, which is only known after
  // listen — ids queued before this call wait and are rendered on start.
  start: (renderer: ThumbnailRenderer, baseUrl: string) => void;
};

type ThumbnailQueueDeps = {
  // The path the renderer opens for an artifact, called at render time. With
  // owner auth on it is a signed path, so it is made just before each render
  // and cannot expire while waiting in the queue.
  artifactPath?: (id: string) => Promise<string>;
  // Fresh metadata at render time: an artifact removed while it was waiting
  // is skipped.
  lookup: (id: string) => Promise<Artifact | null>;
  report?: (message: string) => void;
  store: ThumbnailStore;
};

function defaultReport(message: string): void {
  process.stderr.write(`${message}\n`);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// One render at a time, in enqueue order, so a burst of uploads never opens a
// pile of browser pages at once. Ids are kept in a Set, so an artifact queued
// twice before its turn renders once.
// Every failure (lookup, renderer, store) is reported and the queue moves on:
// nothing here may reject into the caller or become an unhandled rejection.
export function createThumbnailQueue({
  artifactPath = async (id) => `/a/${id}`,
  lookup,
  report = defaultReport,
  store,
}: ThumbnailQueueDeps): ThumbnailQueue {
  const pending = new Set<string>();
  let renderer: ThumbnailRenderer | undefined;
  let baseUrl = '';
  let draining: Promise<void> | undefined;

  async function renderOne(id: string): Promise<void> {
    if (renderer === undefined) {
      return;
    }
    try {
      const artifact = await lookup(id);
      if (artifact === null) {
        return;
      }
      const bytes = await renderer.render({
        id,
        mediaType: artifact.mediaType,
        url: `${baseUrl}${await artifactPath(id)}`,
      });
      await storePreview(id, bytes, lookup, store);
    } catch (error) {
      report(`Thumbnail render failed for ${id}: ${describe(error)}`);
    }
  }

  // Takes the oldest pending id, renders it, and recurses until the set is
  // empty — sequential on purpose (see above), hence recursion, not a loop
  // of awaits.
  async function drain(): Promise<void> {
    const next = pending.values().next();
    if (next.done) {
      return;
    }
    pending.delete(next.value);
    await renderOne(next.value);
    await drain();
  }

  async function run(): Promise<void> {
    try {
      await drain();
    } catch (error) {
      report(`Thumbnail queue stopped draining: ${describe(error)}`);
    } finally {
      draining = undefined;
      // Anything enqueued while the last render was in flight.
      schedule();
    }
  }

  function schedule(): void {
    if (renderer === undefined || draining !== undefined || pending.size === 0) {
      return;
    }
    draining = run();
  }

  // Adds each artifact whose preview needs drawing to `pending`, checking the
  // store one artifact at a time: this runs once at startup, so a remote
  // store gets a steady trickle of checks rather than all of them at once.
  async function queueOutdated(artifacts: Artifact[], index = 0): Promise<void> {
    const artifact = artifacts[index];
    if (artifact === undefined) {
      return;
    }
    if (needsDrawing(await store.lookVersion(artifact.id), artifact.mediaType)) {
      pending.add(artifact.id);
    }
    await queueOutdated(artifacts, index + 1);
  }

  async function idle(): Promise<void> {
    const current = draining;
    if (current === undefined) {
      return;
    }
    await current;
    await idle();
  }

  return {
    backfill: async (artifacts) => {
      await queueOutdated(artifacts);
      schedule();
    },
    enqueue: (id) => {
      pending.add(id);
      schedule();
    },
    idle,
    start: (nextRenderer, nextBaseUrl) => {
      renderer = nextRenderer;
      baseUrl = nextBaseUrl;
      schedule();
    },
  };
}
