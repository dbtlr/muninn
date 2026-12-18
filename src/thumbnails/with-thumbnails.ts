import type { MediaType } from '../artifacts/media.js';
import type { ArtifactService } from '../artifacts/types.js';

export type ThumbnailHooks = {
  enqueue: (id: string, mediaType: MediaType) => void | Promise<void>;
  remove: (id: string) => Promise<void>;
};

// Decorates the artifact service so previews follow the artifact lifecycle:
// a successful create queues a render, a successful remove drops
// the stored preview. Reads pass straight through. Kept outside the service
// itself so the storage rules in artifacts/service.ts stay preview-agnostic.
export function withThumbnails(service: ArtifactService, hooks: ThumbnailHooks): ArtifactService {
  return {
    ...service,
    createArtifact: async (input) => {
      const created = await service.createArtifact(input);
      await hooks.enqueue(created.id, created.mediaType);
      return created;
    },
    removeArtifact: async (id) => {
      const removed = await service.removeArtifact(id);
      if (removed) {
        await hooks.remove(id);
      }
      return removed;
    },
  };
}
