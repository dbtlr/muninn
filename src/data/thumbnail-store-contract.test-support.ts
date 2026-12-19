import { describe, expect, it } from 'vite-plus/test';

import type { ThumbnailStore } from '../thumbnails/types.js';

export function thumbnailStoreContract(name: string, createStore: () => ThumbnailStore): void {
  describe(`${name} thumbnail contract`, () => {
    it('round-trips bytes and the look version that drew them', async () => {
      const store = createStore();
      const bytes = Uint8Array.from([255, 216, 255, 1, 2, 3]);

      await expect(store.lookVersion('abc123')).resolves.toBeNull();
      await expect(store.read('abc123')).resolves.toBeNull();

      await store.write('abc123', bytes, 3);

      await expect(store.lookVersion('abc123')).resolves.toBe(3);
      await expect(store.read('abc123')).resolves.toEqual(bytes);
    });

    it('replaces an existing thumbnail and its look version in place', async () => {
      const store = createStore();

      await store.write('abc123', Uint8Array.from([1]), 1);
      await store.write('abc123', Uint8Array.from([2, 3]), 2);

      await expect(store.read('abc123')).resolves.toEqual(Uint8Array.from([2, 3]));
      await expect(store.lookVersion('abc123')).resolves.toBe(2);
    });

    it('removes a thumbnail with its look version and tolerates removing a missing one', async () => {
      const store = createStore();
      await store.write('abc123', Uint8Array.from([1]), 2);

      await store.remove('abc123');
      await store.remove('abc123');

      await expect(store.lookVersion('abc123')).resolves.toBeNull();
      await expect(store.read('abc123')).resolves.toBeNull();
    });

    // Ids reach the stores from URL parameters, so every adapter refuses
    // anything but a plain id segment, whatever its backend would accept.
    it.each(['../x', 'a/b', '', 'a.b', 'a b'])('rejects the unsafe id %j', async (id) => {
      const store = createStore();

      await expect(store.lookVersion(id)).rejects.toThrow('Invalid thumbnail id');
      await expect(store.read(id)).rejects.toThrow('Invalid thumbnail id');
      await expect(store.write(id, Uint8Array.from([1]), 1)).rejects.toThrow(
        'Invalid thumbnail id',
      );
      await expect(store.remove(id)).rejects.toThrow('Invalid thumbnail id');
    });
  });
}
