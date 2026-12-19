import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { UNRECORDED_LOOK_VERSION } from '../thumbnails/look.js';
import { FilesystemThumbnailStore } from './filesystem-thumbnail-store.js';
import { thumbnailStoreContract } from './thumbnail-store-contract.test-support.js';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'artifacts-thumbs-'));
});

afterEach(async () => {
  await rm(dir, { force: true, recursive: true });
});

// A nested, not-yet-existing directory: the store creates it on demand.
thumbnailStoreContract('filesystem', () => new FilesystemThumbnailStore(join(dir, 'thumbs')));

describe('FilesystemThumbnailStore', () => {
  it('keeps one JPEG and one look record per artifact and no temporary files', async () => {
    const store = new FilesystemThumbnailStore(join(dir, 'thumbs'));

    await store.write('abc123', Uint8Array.from([1]), 1);
    await store.write('abc123', Uint8Array.from([2, 3]), 2);

    const files = await readdir(join(dir, 'thumbs'));
    expect(files.toSorted()).toEqual(['abc123.jpg', 'abc123.look']);
  });

  // Every preview stored before look versions existed has a JPEG and no record.
  it('counts a JPEG without a look record as the unrecorded version', async () => {
    await mkdir(join(dir, 'thumbs'));
    await writeFile(join(dir, 'thumbs', 'abc123.jpg'), Uint8Array.from([1]));
    const store = new FilesystemThumbnailStore(join(dir, 'thumbs'));

    await expect(store.lookVersion('abc123')).resolves.toBe(UNRECORDED_LOOK_VERSION);
  });

  // A record without its JPEG is not a preview: the gallery has nothing to show.
  it('reports no preview for a look record without its JPEG', async () => {
    await mkdir(join(dir, 'thumbs'));
    await writeFile(join(dir, 'thumbs', 'abc123.look'), '2');
    const store = new FilesystemThumbnailStore(join(dir, 'thumbs'));

    await expect(store.lookVersion('abc123')).resolves.toBeNull();
  });
});
