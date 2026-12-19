import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { UNRECORDED_LOOK_VERSION } from '../thumbnails/look.js';
import type { ThumbnailStore } from '../thumbnails/types.js';
import { isSafeId } from './safe-id.js';

function pathFor(dir: string, id: string, extension: 'jpg' | 'look' = 'jpg'): string {
  if (!isSafeId(id)) {
    throw new Error(`Invalid thumbnail id ${JSON.stringify(id)}`);
  }
  return join(dir, `${id}.${extension}`);
}

// The file's contents, or null when it does not exist.
function readIfPresent(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

// Writes through a temp file and a rename, so a reader sees the old file or
// the new one, never part of one.
function replaceFile(path: string, data: Uint8Array | string): void {
  const temp = `${path}.${String(process.pid)}.tmp`;
  writeFileSync(temp, data);
  renameSync(temp, path);
}

// One JPEG per artifact under `dir`, written atomically so the /a/:id/thumb
// route can never serve a half-written image. Beside each JPEG, `<id>.look`
// holds the look version that drew it. The JPEG is written first: a stop
// between the two writes leaves the previous record (or none), which catch-up
// reads as outdated unless it happens to match, so the preview is drawn again
// at worst once.
export class FilesystemThumbnailStore implements ThumbnailStore {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  // A record that is missing, or that does not hold a positive integer,
  // counts as unrecorded: catch-up then redraws the preview unless its kind
  // is still at that version. Any other read error rejects.
  async lookVersion(id: string): Promise<number | null> {
    if (!existsSync(pathFor(this.dir, id))) {
      return null;
    }
    const version = Number(readIfPresent(pathFor(this.dir, id, 'look'))?.toString('utf8'));
    return Number.isSafeInteger(version) && version > 0 ? version : UNRECORDED_LOOK_VERSION;
  }

  // Read-then-check rather than check-then-read, so a remove landing between
  // the two cannot turn a missing file into a thrown error.
  async read(id: string): Promise<Uint8Array | null> {
    const bytes = readIfPresent(pathFor(this.dir, id));
    return bytes === null ? null : new Uint8Array(bytes);
  }

  // The JPEG goes first, so a stop between the two leaves no preview behind.
  async remove(id: string): Promise<void> {
    rmSync(pathFor(this.dir, id), { force: true });
    rmSync(pathFor(this.dir, id, 'look'), { force: true });
  }

  async write(id: string, bytes: Uint8Array, lookVersion: number): Promise<void> {
    const path = pathFor(this.dir, id);
    mkdirSync(this.dir, { recursive: true });
    replaceFile(path, bytes);
    replaceFile(pathFor(this.dir, id, 'look'), String(lookVersion));
  }
}
