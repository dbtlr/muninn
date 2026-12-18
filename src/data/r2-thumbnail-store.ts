import type { ThumbnailStore } from '../thumbnails/types.js';
import { readObject } from './r2-bucket.js';
import type { ListableR2Bucket } from './r2-bucket.js';
import { isSafeId } from './safe-id.js';

const PREFIX = 'thumbs/';

function keyFor(id: string): string {
  if (!isSafeId(id)) {
    throw new Error(`Invalid thumbnail id ${JSON.stringify(id)}`);
  }
  return `${PREFIX}${id}.jpg`;
}

// One JPEG per artifact as an R2 object keyed `thumbs/<id>.jpg`, the layout
// of the filesystem store's directory. The prefix keeps thumbnails apart from
// artifact content when both stores share a bucket. A put is atomic, so the
// /a/:id/thumb route can never serve a half-written image.
export class R2ThumbnailStore implements ThumbnailStore {
  private readonly bucket: ListableR2Bucket;

  constructor(bucket: ListableR2Bucket) {
    this.bucket = bucket;
  }

  async has(id: string): Promise<boolean> {
    return (await this.bucket.head(keyFor(id))) !== null;
  }

  // The scheduled scan needs one list per page instead of a separate R2
  // request for every artifact in the gallery.
  async missing(ids: string[]): Promise<string[]> {
    const pending = new Map(ids.map((id) => [keyFor(id), id]));
    const options: { prefix: string; cursor?: string } = { prefix: PREFIX };
    while (pending.size > 0) {
      // oxlint-disable-next-line no-await-in-loop -- R2 returns the cursor for the next page.
      const page = await this.bucket.list(options);
      for (const { key } of page.objects) {
        pending.delete(key);
      }
      if (!page.truncated) {
        break;
      }
      options.cursor = page.cursor;
    }
    return [...pending.values()];
  }

  async read(id: string): Promise<Uint8Array | null> {
    return readObject(this.bucket, keyFor(id));
  }

  // R2 deletes of a missing key succeed, so removal is already idempotent.
  async remove(id: string): Promise<void> {
    await this.bucket.delete(keyFor(id));
  }

  async write(id: string, bytes: Uint8Array): Promise<void> {
    await this.bucket.put(keyFor(id), bytes);
  }
}
