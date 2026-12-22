import type { ListableR2Bucket } from './r2-bucket.js';
import { isSafeId } from './safe-id.js';

const PREFIX = 'thumb-failures/';
const BROWSER_QUOTA = 'thumb-browser-quota';
const HOUR_MS = 60 * 60 * 1000;
const MAX_WAIT_MS = 24 * HOUR_MS;

export type PreviewFailure = { failures: number; retryAt: Date };

function keyFor(id: string): string {
  if (!isSafeId(id)) {
    throw new Error(`Invalid preview failure id ${JSON.stringify(id)}`);
  }
  return `${PREFIX}${id}`;
}

// A record that cannot be read counts as no failure, so the preview is tried
// again rather than skipped forever.
function parse(metadata: Record<string, string> | undefined): PreviewFailure | null {
  const failures = Number(metadata?.failures);
  const retryAt = new Date(metadata?.retryAt ?? Number.NaN);
  if (!Number.isInteger(failures) || failures < 1 || Number.isNaN(retryAt.getTime())) {
    return null;
  }
  return { failures, retryAt };
}

// 1 h after the first failure, doubling after each one, at most a day.
function waitAfter(failures: number): number {
  return Math.min(HOUR_MS * 2 ** (failures - 1), MAX_WAIT_MS);
}

// The Worker's memory of previews that failed or were declined, so the
// ten-minute scan and queued copies do not open a billable browser page for
// them on every run. Each record is an empty R2 object keyed
// `thumb-failures/<id>`, apart from `thumbs/` in the shared bucket. Its
// custom metadata holds the failure count and the earliest retry time, which
// one list call returns for every record. The wait never becomes permanent:
// a file broken by a renderer bug recovers once a later deploy fixes it.
export class R2PreviewFailureStore {
  private readonly bucket: ListableR2Bucket;
  private readonly now: () => Date;

  constructor(bucket: ListableR2Bucket, now: () => Date = () => new Date()) {
    this.bucket = bucket;
    this.now = now;
  }

  // A single marker covers all files and Worker invocations. Compare UTC
  // dates so a late write at midnight cannot extend yesterday's pause.
  async pauseBrowser(at: Date): Promise<void> {
    await this.bucket.put(BROWSER_QUOTA, new Uint8Array(), {
      customMetadata: { day: at.toISOString().slice(0, 10) },
    });
  }

  async isBrowserPaused(): Promise<boolean> {
    const marker = await this.bucket.head(BROWSER_QUOTA);
    return marker?.customMetadata?.day === this.now().toISOString().slice(0, 10);
  }

  async clear(id: string): Promise<void> {
    await this.bucket.delete(keyFor(id));
  }

  async isWaiting(id: string): Promise<boolean> {
    const failure = parse((await this.bucket.head(keyFor(id)))?.customMetadata);
    return failure !== null && failure.retryAt > this.now();
  }

  // Counts one more failure and returns when the preview may be tried again.
  // Two consumers recording at once can lose a count, which only shortens
  // one wait.
  async record(id: string): Promise<PreviewFailure> {
    const key = keyFor(id);
    const previous = parse((await this.bucket.head(key))?.customMetadata);
    const failures = (previous?.failures ?? 0) + 1;
    const retryAt = new Date(this.now().getTime() + waitAfter(failures));
    await this.bucket.put(key, new Uint8Array(), {
      customMetadata: { failures: String(failures), retryAt: retryAt.toISOString() },
    });
    return { failures, retryAt };
  }

  // The IDs whose wait has not passed yet, for the scheduled scan.
  async waiting(): Promise<Set<string>> {
    const ids = new Set<string>();
    const now = this.now();
    const options: { prefix: string; cursor?: string; include: 'customMetadata'[] } = {
      include: ['customMetadata'],
      prefix: PREFIX,
    };
    for (;;) {
      // oxlint-disable-next-line no-await-in-loop -- R2 returns the cursor for the next page.
      const page = await this.bucket.list(options);
      for (const { customMetadata, key } of page.objects) {
        const failure = parse(customMetadata);
        if (failure !== null && failure.retryAt > now) {
          ids.add(key.slice(PREFIX.length));
        }
      }
      if (!page.truncated) {
        return ids;
      }
      options.cursor = page.cursor;
    }
  }
}
