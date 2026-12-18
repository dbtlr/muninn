import type { ArtifactService } from '../artifacts/types.js';
import type { ThumbnailStore } from './types.js';

// Removal drops metadata before deleting the preview. Check both sides of
// the write so a removal during capture or during the write leaves no orphan.
export async function storePreview(
  id: string,
  bytes: Uint8Array | null,
  lookup: ArtifactService['findArtifact'],
  store: ThumbnailStore,
): Promise<void> {
  if (bytes === null || (await lookup(id)) === null) {
    return;
  }
  await store.write(id, bytes);
  if ((await lookup(id)) === null) {
    await store.remove(id);
  }
}
