import { describe, expect, it, vi } from 'vite-plus/test';

import type { MediaType } from '../artifacts/media.js';
import type { Artifact } from '../artifacts/types.js';
import { currentLookVersion } from './look.js';
import { createThumbnailQueue } from './queue.js';
import type { ThumbnailRenderer, ThumbnailStore, ThumbnailTarget } from './types.js';

function artifact(id: string, mediaType: MediaType = 'text/html'): Artifact {
  return {
    createdAt: '2026-09-24T10:00:00.000Z',
    description: 'd',
    id,
    mediaType,
    project: 'p',
    title: id,
  };
}

function memoryStore(): ThumbnailStore & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  const looks = new Map<string, number>();
  return {
    files,
    lookVersion: async (id) => (files.has(id) ? (looks.get(id) ?? 1) : null),
    read: async (id) => files.get(id) ?? null,
    remove: async (id) => {
      files.delete(id);
      looks.delete(id);
    },
    write: async (id, bytes, lookVersion) => {
      files.set(id, bytes);
      looks.set(id, lookVersion);
    },
  };
}

function fakeRenderer(
  render: (target: ThumbnailTarget) => Promise<Uint8Array | null>,
): ThumbnailRenderer & { calls: ThumbnailTarget[] } {
  const calls: ThumbnailTarget[] = [];
  return {
    calls,
    close: () => Promise.resolve(),
    render: (target) => {
      calls.push(target);
      return render(target);
    },
  };
}

// A render whose completion the test controls.
function gate(): { open: () => void; wait: Promise<void> } {
  const { promise, resolve } = Promise.withResolvers<void>();
  return { open: resolve, wait: promise };
}

// A lookup that finds every id.
const found = async (id: string): Promise<Artifact> => artifact(id);

const bytesFor = (id: string) => new TextEncoder().encode(`jpeg:${id}`);
const BASE = 'http://127.0.0.1:3000';

describe('createThumbnailQueue', () => {
  it('defers rendering until started, then renders each id once in order', async () => {
    const store = memoryStore();
    const artifacts = new Map([
      ['a', artifact('a')],
      ['b', artifact('b')],
    ]);
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({
      lookup: async (id) => artifacts.get(id) ?? null,
      store,
    });

    queue.enqueue('a');
    queue.enqueue('b');
    await queue.idle();
    expect(renderer.calls).toEqual([]);

    queue.start(renderer, BASE);
    await queue.idle();

    expect(renderer.calls.map((call) => call.id)).toEqual(['a', 'b']);
    expect(renderer.calls[0]).toEqual({ id: 'a', mediaType: 'text/html', url: `${BASE}/a/a` });
    await expect(store.read('a')).resolves.toEqual(bytesFor('a'));
    await expect(store.read('b')).resolves.toEqual(bytesFor('b'));
  });

  it('asks for each artifact path when its render starts, not when it is queued', async () => {
    const store = memoryStore();
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const asked: string[] = [];
    const queue = createThumbnailQueue({
      artifactPath: async (id) => {
        asked.push(id);
        return `/a/${id}?signature=${String(asked.length)}`;
      },
      lookup: found,
      store,
    });

    queue.enqueue('a');
    await queue.idle();
    expect(asked).toEqual([]);

    queue.start(renderer, BASE);
    await queue.idle();

    expect(renderer.calls.map((call) => call.url)).toEqual([`${BASE}/a/a?signature=1`]);
  });

  it('coalesces an id enqueued again while it is still pending', async () => {
    const store = memoryStore();
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({ lookup: found, store });

    queue.enqueue('a');
    queue.enqueue('a');
    queue.start(renderer, BASE);
    await queue.idle();

    expect(renderer.calls).toHaveLength(1);
  });

  it('re-renders an id enqueued after its previous render finished', async () => {
    const store = memoryStore();
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({ lookup: found, store });
    queue.start(renderer, BASE);

    queue.enqueue('a');
    await queue.idle();
    queue.enqueue('a');
    await queue.idle();

    expect(renderer.calls).toHaveLength(2);
  });

  it('picks up an id enqueued while another render is in flight', async () => {
    const store = memoryStore();
    const first = gate();
    const renderer = fakeRenderer(async (target) => {
      if (target.id === 'a') {
        await first.wait;
      }
      return bytesFor(target.id);
    });
    const queue = createThumbnailQueue({ lookup: found, store });
    queue.start(renderer, BASE);

    queue.enqueue('a');
    await vi.waitFor(() => {
      expect(renderer.calls.map((call) => call.id)).toEqual(['a']);
    });
    queue.enqueue('b');
    first.open();
    await queue.idle();

    expect(renderer.calls.map((call) => call.id)).toEqual(['a', 'b']);
    await expect(store.lookVersion('b')).resolves.not.toBeNull();
  });

  it('skips an artifact that was removed before its turn', async () => {
    const store = memoryStore();
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({ lookup: async () => null, store });
    queue.start(renderer, BASE);

    queue.enqueue('gone');
    await queue.idle();

    expect(renderer.calls).toEqual([]);
    expect(store.files.size).toBe(0);
  });

  it('does not write a preview for an artifact removed while it was rendering', async () => {
    const store = memoryStore();
    const artifacts = new Map([['a', artifact('a')]]);
    const inFlight = gate();
    const renderer = fakeRenderer(async (target) => {
      await inFlight.wait;
      return bytesFor(target.id);
    });
    const queue = createThumbnailQueue({
      lookup: async (id) => artifacts.get(id) ?? null,
      store,
    });
    queue.start(renderer, BASE);

    queue.enqueue('a');
    await Promise.resolve();
    // What the service decorator does on remove: metadata gone, file dropped.
    artifacts.delete('a');
    await store.remove('a');
    inFlight.open();
    await queue.idle();

    await expect(store.lookVersion('a')).resolves.toBeNull();
  });

  it('drops a preview whose artifact was removed while it was being written', async () => {
    const store = memoryStore();
    const artifacts = new Map([['a', artifact('a')]]);
    const writeStarted = gate();
    const writeLands = gate();
    const write = store.write;
    store.write = async (id, bytes, lookVersion) => {
      writeStarted.open();
      await writeLands.wait;
      await write(id, bytes, lookVersion);
    };
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({
      lookup: async (id) => artifacts.get(id) ?? null,
      store,
    });
    queue.start(renderer, BASE);

    queue.enqueue('a');
    await writeStarted.wait;
    // The remove lands after the queue's existence check but before its write.
    artifacts.delete('a');
    await store.remove('a');
    writeLands.open();
    await queue.idle();

    await expect(store.lookVersion('a')).resolves.toBeNull();
  });

  it('keeps draining after a renderer failure and reports it', async () => {
    const store = memoryStore();
    const reported: string[] = [];
    const renderer = fakeRenderer((target) =>
      target.id === 'bad'
        ? Promise.reject(new Error('boom'))
        : Promise.resolve(bytesFor(target.id)),
    );
    const queue = createThumbnailQueue({
      lookup: found,
      report: (message) => {
        reported.push(message);
      },
      store,
    });
    queue.start(renderer, BASE);

    queue.enqueue('bad');
    queue.enqueue('good');
    await queue.idle();

    await expect(store.lookVersion('bad')).resolves.toBeNull();
    await expect(store.read('good')).resolves.toEqual(bytesFor('good'));
    expect(reported).toEqual(['Thumbnail render failed for bad: boom']);
  });

  it('reports a throwing lookup instead of rejecting, and keeps draining', async () => {
    const store = memoryStore();
    const reported: string[] = [];
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({
      lookup: async (id) => {
        if (id === 'locked') {
          throw new Error('SQLITE_BUSY: database is locked');
        }
        return artifact(id);
      },
      report: (message) => {
        reported.push(message);
      },
      store,
    });
    queue.start(renderer, BASE);

    queue.enqueue('locked');
    queue.enqueue('fine');
    await expect(queue.idle()).resolves.toBeUndefined();

    expect(reported).toEqual([
      'Thumbnail render failed for locked: SQLITE_BUSY: database is locked',
    ]);
    await expect(store.lookVersion('fine')).resolves.not.toBeNull();
  });

  it('stores nothing when the renderer declines with null', async () => {
    const store = memoryStore();
    const renderer = fakeRenderer(() => Promise.resolve(null));
    const queue = createThumbnailQueue({ lookup: found, store });
    queue.start(renderer, BASE);

    queue.enqueue('a');
    await queue.idle();

    expect(store.files.size).toBe(0);
  });

  it('checks stored thumbnails one at a time during backfill', async () => {
    const store = memoryStore();
    const lookVersion = store.lookVersion;
    let inFlight = 0;
    let most = 0;
    store.lookVersion = async (id) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      await Promise.resolve();
      inFlight -= 1;
      return lookVersion(id);
    };
    const queue = createThumbnailQueue({ lookup: found, store });

    await queue.backfill([artifact('a'), artifact('b'), artifact('c')]);

    expect(most).toBe(1);
  });

  it('backfills artifacts without a current thumbnail and leaves current ones', async () => {
    const store = memoryStore();
    const markdown = currentLookVersion('text/markdown');
    await store.write('current', bytesFor('current'), markdown);
    await store.write('older', bytesFor('older'), markdown - 1);
    await store.write('newer', bytesFor('newer'), markdown + 1);
    const items = [
      artifact('current', 'text/markdown'),
      artifact('older', 'text/markdown'),
      artifact('newer', 'text/markdown'),
      artifact('need', 'text/markdown'),
    ];
    const lookup = async (id: string) => items.find((item) => item.id === id) ?? null;
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(`${target.id}:v2`)));
    const queue = createThumbnailQueue({ lookup, store });
    queue.start(renderer, BASE);

    await queue.backfill(items);
    await queue.idle();

    // A version that differs either way is redrawn, so a rollback redraws too.
    expect(renderer.calls.map((call) => call.id)).toEqual(['older', 'newer', 'need']);
    await expect(store.read('current')).resolves.toEqual(bytesFor('current'));
    await expect(store.read('older')).resolves.toEqual(bytesFor('older:v2'));
    await expect(store.lookVersion('older')).resolves.toBe(markdown);
    await expect(store.lookVersion('newer')).resolves.toBe(markdown);
  });

  it('records the look version of the artifact kind with each preview', async () => {
    const store = memoryStore();
    const items = [artifact('page'), artifact('notes', 'text/plain')];
    const lookup = async (id: string) => items.find((item) => item.id === id) ?? null;
    const renderer = fakeRenderer((target) => Promise.resolve(bytesFor(target.id)));
    const queue = createThumbnailQueue({ lookup, store });
    queue.start(renderer, BASE);

    queue.enqueue('page');
    queue.enqueue('notes');
    await queue.idle();

    await expect(store.lookVersion('page')).resolves.toBe(currentLookVersion('text/html'));
    await expect(store.lookVersion('notes')).resolves.toBe(currentLookVersion('text/plain'));
  });

  it('keeps an outdated preview when its redraw fails or is declined', async () => {
    const store = memoryStore();
    const old = currentLookVersion('text/markdown') - 1;
    await store.write('fails', bytesFor('fails'), old);
    await store.write('declined', bytesFor('declined'), old);
    const items = [artifact('fails', 'text/markdown'), artifact('declined', 'text/markdown')];
    const lookup = async (id: string) => items.find((item) => item.id === id) ?? null;
    const renderer = fakeRenderer((target) =>
      target.id === 'fails' ? Promise.reject(new Error('boom')) : Promise.resolve(null),
    );
    const queue = createThumbnailQueue({ lookup, report: () => {}, store });
    queue.start(renderer, BASE);

    await queue.backfill(items);
    await queue.idle();

    expect(renderer.calls).toHaveLength(2);
    await expect(store.read('fails')).resolves.toEqual(bytesFor('fails'));
    await expect(store.lookVersion('fails')).resolves.toBe(old);
    await expect(store.read('declined')).resolves.toEqual(bytesFor('declined'));
    await expect(store.lookVersion('declined')).resolves.toBe(old);
  });
});
