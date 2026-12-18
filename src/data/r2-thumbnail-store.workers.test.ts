import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { R2ArtifactContentStore } from './r2-artifact-content-store.js';
import { emptyBucket } from './r2-bucket.test-support.js';
import { R2ThumbnailStore } from './r2-thumbnail-store.js';
import { thumbnailStoreContract } from './thumbnail-store-contract.test-support.js';

beforeEach(() => emptyBucket(env.MUNINN_BUCKET));

thumbnailStoreContract('r2', () => new R2ThumbnailStore(env.MUNINN_BUCKET));

describe('R2ThumbnailStore', () => {
  it('checks every R2 page before reporting missing previews', async () => {
    const bucket = env.MUNINN_BUCKET;
    const store = new R2ThumbnailStore({
      delete: (key) => bucket.delete(key),
      get: (key) => bucket.get(key),
      head: (key) => bucket.head(key),
      list: async (options) =>
        options?.cursor === 'next'
          ? { objects: [{ key: 'thumbs/b.jpg' }], truncated: false }
          : { cursor: 'next', objects: [{ key: 'thumbs/a.jpg' }], truncated: true },
      put: (key, bytes) => bucket.put(key, bytes),
    });
    await expect(store.missing(['a', 'b', 'c'])).resolves.toEqual(['c']);
  });

  it('shares a bucket with the content store without touching its objects', async () => {
    const content = new R2ArtifactContentStore(env.MUNINN_BUCKET);
    const thumbnails = new R2ThumbnailStore(env.MUNINN_BUCKET);
    await content.write('abc123', 'image/jpeg', Uint8Array.from([1]));
    await thumbnails.write('abc123', Uint8Array.from([2]));

    await thumbnails.remove('abc123');

    await expect(content.read('abc123', 'image/jpeg')).resolves.toEqual(Uint8Array.from([1]));
  });
});
