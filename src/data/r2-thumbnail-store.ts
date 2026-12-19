import { UNRECORDED_LOOK_VERSION } from '../thumbnails/look.js';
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

// The look version in an object's custom metadata. A preview stored before
// look versions existed has none and counts as unrecorded.
function lookFrom(customMetadata: Record<string, string> | undefined): number {
  const version = Number(customMetadata?.look);
  return Number.isSafeInteger(version) && version > 0 ? version : UNRECORDED_LOOK_VERSION;
}

// One JPEG per artifact as an R2 object keyed `thumbs/<id>.jpg`, the layout
// of the filesystem store's directory. The prefix keeps thumbnails apart from
// artifact content when both stores share a bucket. The look version that
// drew the JPEG is the object's `look` custom metadata. A put writes both at
// once, so the /a/:id/thumb route can never serve a half-written image.
export class R2ThumbnailStore implements ThumbnailStore {
  private readonly bucket: ListableR2Bucket;

  constructor(bucket: ListableR2Bucket) {
    this.bucket = bucket;
  }

  async lookVersion(id: string): Promise<number | null> {
    const object = await this.bucket.head(keyFor(id));
    return object === null ? null : lookFrom(object.customMetadata);
  }

  // The IDs in `wanted` (ID to current look version) whose preview is missing
  // or was drawn with another version. The scheduled scan needs one list per
  // page instead of a separate R2 request for every artifact in the gallery.
  async outdated(wanted: ReadonlyMap<string, number>): Promise<string[]> {
    const pending = new Map([...wanted].map(([id, look]) => [keyFor(id), { id, look }]));
    const options: { prefix: string; cursor?: string; include: 'customMetadata'[] } = {
      include: ['customMetadata'],
      prefix: PREFIX,
    };
    while (pending.size > 0) {
      // oxlint-disable-next-line no-await-in-loop -- R2 returns the cursor for the next page.
      const page = await this.bucket.list(options);
      for (const { customMetadata, key } of page.objects) {
        if (pending.get(key)?.look === lookFrom(customMetadata)) {
          pending.delete(key);
        }
      }
      if (!page.truncated) {
        break;
      }
      options.cursor = page.cursor;
    }
    return [...pending.values()].map(({ id }) => id);
  }

  async read(id: string): Promise<Uint8Array | null> {
    return readObject(this.bucket, keyFor(id));
  }

  // R2 deletes of a missing key succeed, so removal is already idempotent.
  async remove(id: string): Promise<void> {
    await this.bucket.delete(keyFor(id));
  }

  async write(id: string, bytes: Uint8Array, lookVersion: number): Promise<void> {
    await this.bucket.put(keyFor(id), bytes, {
      customMetadata: { look: String(lookVersion) },
    });
  }
}
