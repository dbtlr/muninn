import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vite-plus/test';

import { UNRECORDED_LOOK_VERSION } from '../thumbnails/look.js';
import { R2ArtifactContentStore } from './r2-artifact-content-store.js';
import { emptyBucket } from './r2-bucket.test-support.js';
import { R2ThumbnailStore } from './r2-thumbnail-store.js';
import { thumbnailStoreContract } from './thumbnail-store-contract.test-support.js';

beforeEach(() => emptyBucket(env.MUNINN_BUCKET));

thumbnailStoreContract('r2', () => new R2ThumbnailStore(env.MUNINN_BUCKET));

describe('R2ThumbnailStore', () => {
  it('checks every R2 page before reporting missing and outdated previews', async () => {
    const bucket = env.MUNINN_BUCKET;
    const store = new R2ThumbnailStore({
      delete: (key) => bucket.delete(key),
      get: (key) => bucket.get(key),
      head: (key) => bucket.head(key),
      list: async (options) => {
        // Without metadata every preview would look unrecorded.
        if (options?.include?.includes('customMetadata') !== true) {
          return { objects: [], truncated: false };
        }
        if (options.cursor === 'next') {
          return {
            objects: [
              { customMetadata: { look: '2' }, key: 'thumbs/b.jpg' },
              { customMetadata: { look: '1' }, key: 'thumbs/c.jpg' },
            ],
            truncated: false,
          };
        }
        return {
          cursor: 'next',
          objects: [{ customMetadata: { look: '2' }, key: 'thumbs/a.jpg' }],
          truncated: true,
        };
      },
      put: (key, bytes) => bucket.put(key, bytes),
    });
    const wanted = new Map([
      ['a', 2],
      ['b', 2],
      ['c', 2],
      ['d', 1],
    ]);
    await expect(store.outdated(wanted)).resolves.toEqual(['c', 'd']);
  });

  // Every preview stored before look versions existed has no `look` metadata.
  it('counts a preview without look metadata as the unrecorded version', async () => {
    await env.MUNINN_BUCKET.put('thumbs/abc123.jpg', Uint8Array.from([1]));
    const store = new R2ThumbnailStore(env.MUNINN_BUCKET);

    await expect(store.lookVersion('abc123')).resolves.toBe(UNRECORDED_LOOK_VERSION);
    await expect(store.outdated(new Map([['abc123', UNRECORDED_LOOK_VERSION]]))).resolves.toEqual(
      [],
    );
    await expect(store.outdated(new Map([['abc123', 2]]))).resolves.toEqual(['abc123']);
  });

  it('shares a bucket with the content store without touching its objects', async () => {
    const content = new R2ArtifactContentStore(env.MUNINN_BUCKET);
    const thumbnails = new R2ThumbnailStore(env.MUNINN_BUCKET);
    await content.write('abc123', 'image/jpeg', Uint8Array.from([1]));
    await thumbnails.write('abc123', Uint8Array.from([2]), 1);

    await thumbnails.remove('abc123');

    await expect(content.read('abc123', 'image/jpeg')).resolves.toEqual(Uint8Array.from([1]));
  });
});
