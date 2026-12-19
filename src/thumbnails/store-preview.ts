import type { ArtifactService } from '../artifacts/types.js';
import { currentLookVersion } from './look.js';
import type { ThumbnailStore } from './types.js';

// Removal drops metadata before deleting the preview. Check both sides of
// the write so a removal during capture or during the write leaves no orphan.
// The preview records the look version of the artifact's kind. A null render
// writes nothing, so a previous preview stays.
export async function storePreview(
  id: string,
  bytes: Uint8Array | null,
  lookup: ArtifactService['findArtifact'],
  store: ThumbnailStore,
): Promise<void> {
  const artifact = bytes === null ? null : await lookup(id);
  if (bytes === null || artifact === null) {
    return;
  }
  await store.write(id, bytes, currentLookVersion(artifact.mediaType));
  if ((await lookup(id)) === null) {
    await store.remove(id);
  }
}
