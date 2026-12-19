import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { emptyBucket } from './r2-bucket.test-support.js';
import { R2PreviewFailureStore } from './r2-preview-failure-store.js';
import { R2ThumbnailStore } from './r2-thumbnail-store.js';

const HOUR = 60 * 60 * 1000;
const START = new Date('2026-12-19T00:00:00.000Z');

beforeEach(() => emptyBucket(env.MUNINN_BUCKET));

// A store whose clock the test moves by hand.
function storeAt(start = START) {
  let now = start;
  const store = new R2PreviewFailureStore(env.MUNINN_BUCKET, () => now);
  return {
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    store,
  };
}

describe('R2PreviewFailureStore', () => {
  it('waits an hour after a first failure, then lets the preview be tried again', async () => {
    const { advance, store } = storeAt();
    await expect(store.isWaiting('abc')).resolves.toBe(false);

    const failure = await store.record('abc');

    expect(failure).toEqual({ failures: 1, retryAt: new Date(START.getTime() + HOUR) });
    await expect(store.isWaiting('abc')).resolves.toBe(true);
    advance(HOUR - 1);
    await expect(store.isWaiting('abc')).resolves.toBe(true);
    advance(1);
    await expect(store.isWaiting('abc')).resolves.toBe(false);
  });

  it('doubles the wait after each failure up to one day', async () => {
    const { store } = storeAt();
    const waits = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each failure reads the one before it
      const { retryAt } = await store.record('abc');
      waits.push((retryAt.getTime() - START.getTime()) / HOUR);
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 24, 24]);
  });

  it('forgets a failure when cleared', async () => {
    const { store } = storeAt();
    await store.record('abc');
    await store.record('abc');

    await store.clear('abc');

    await expect(store.isWaiting('abc')).resolves.toBe(false);
    await expect(store.record('abc')).resolves.toMatchObject({ failures: 1 });
  });

  it('lists only the previews still inside their wait', async () => {
    const { advance, store } = storeAt();
    await store.record('due');
    advance(HOUR);
    await store.record('later');
    await store.record('later');

    await expect(store.waiting()).resolves.toEqual(new Set(['later']));
  });

  it('reads every R2 page when listing waits', async () => {
    const bucket = env.MUNINN_BUCKET;
    const future = new Date(START.getTime() + HOUR).toISOString();
    const metadata = { failures: '1', retryAt: future };
    const store = new R2PreviewFailureStore(
      {
        delete: (key) => bucket.delete(key),
        get: (key) => bucket.get(key),
        head: (key) => bucket.head(key),
        list: async (options) => {
          expect(options?.include).toEqual(['customMetadata']);
          return options?.cursor === 'next'
            ? {
                objects: [{ customMetadata: metadata, key: 'thumb-failures/b' }],
                truncated: false,
              }
            : {
                cursor: 'next',
                objects: [{ customMetadata: metadata, key: 'thumb-failures/a' }],
                truncated: true,
              };
        },
        put: (key, bytes, options) => bucket.put(key, bytes, options),
      },
      () => START,
    );
    await expect(store.waiting()).resolves.toEqual(new Set(['a', 'b']));
  });

  it('treats an unreadable record as no failure', async () => {
    const { store } = storeAt();
    await env.MUNINN_BUCKET.put('thumb-failures/abc', new Uint8Array(), {
      customMetadata: { failures: 'many', retryAt: 'soon' },
    });

    await expect(store.isWaiting('abc')).resolves.toBe(false);
    await expect(store.waiting()).resolves.toEqual(new Set());
    await expect(store.record('abc')).resolves.toMatchObject({ failures: 1 });
  });

  it('keeps failure records apart from stored previews in a shared bucket', async () => {
    const { store } = storeAt();
    const thumbnails = new R2ThumbnailStore(env.MUNINN_BUCKET);
    await store.record('abc');

    await expect(thumbnails.lookVersion('abc')).resolves.toBeNull();
    await expect(thumbnails.outdated(new Map([['abc', 1]]))).resolves.toEqual(['abc']);
  });

  it('refuses an id that is not safe as an object key', async () => {
    const { store } = storeAt();
    await expect(store.record('../files/abc')).rejects.toThrow('Invalid preview failure id');
  });
});
