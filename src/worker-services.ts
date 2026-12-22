import type { BrowserWorker } from '@cloudflare/playwright';

import { createArtifactService } from './artifacts/service.js';
import { createOwnerAuth, resolveOwnerPassword } from './auth/owner-auth.js';
import type { OwnerAuth } from './auth/owner-auth.js';
import { D1ArtifactMetadataStore } from './data/d1-artifact-metadata-store.js';
import type { D1DatabaseBinding } from './data/d1-database.js';
import { D1OwnerAuthStore } from './data/d1-owner-auth-store.js';
import { D1SecretStore } from './data/d1-secret-store.js';
import { R2ArtifactContentStore } from './data/r2-artifact-content-store.js';
import type { ListableR2Bucket } from './data/r2-bucket.js';
import { R2PreviewFailureStore } from './data/r2-preview-failure-store.js';
import { R2ThumbnailStore } from './data/r2-thumbnail-store.js';
import { legacyEnvNames } from './legacy-env.js';
import { createSecretService } from './secrets/service.js';
import type { SecretService } from './secrets/types.js';
import type { AppServices } from './services.js';
import { canCapture } from './thumbnails/capture.js';
import { withThumbnails } from './thumbnails/with-thumbnails.js';
import { resolvePublicBaseUrl } from './urls.js';
import type { AssetsBinding } from './worker-static-files.js';

// The Worker's bindings, from wrangler.jsonc, and its settings, which are
// text bindings: vars and secrets. workerd also copies the text bindings into
// process.env, where the shared app reads the public base URL.
export type WorkerEnv = {
  ASSETS: AssetsBinding;
  BROWSER: BrowserWorker;
  MUNINN_BUCKET: ListableR2Bucket;
  MUNINN_DB: D1DatabaseBinding;
  MUNINN_THUMBNAILS: {
    send: (id: string) => Promise<unknown>;
    sendBatch: (messages: { body: string }[]) => Promise<unknown>;
  };
  MUNINN_OWNER_PASSWORD?: unknown;
  MUNINN_PUBLIC_BASE_URL?: unknown;
};

// Cloudflare sets this header to the client's address itself, so the
// per-client login limit needs no operator setting here.
const CLIENT_ADDRESS_HEADER = 'cf-connecting-ip';

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

// A Worker setting that is missing or invalid: the owner password, the
// public base URL, or variables under the old ARTIFACTS_ prefix,
// listed in `legacyNames`. worker.ts turns it into the public error, which
// names the setting; the cause, which may hold the setting's value, is not
// shown or logged.
export class WorkerConfigError extends Error {
  readonly legacyNames: string[];
  readonly setting: 'ARTIFACTS_*' | 'MUNINN_OWNER_PASSWORD' | 'MUNINN_PUBLIC_BASE_URL';

  constructor(setting: WorkerConfigError['setting'], legacyNames: string[] = []) {
    super(`Invalid Worker setting ${setting}`);
    this.name = 'WorkerConfigError';
    this.legacyNames = legacyNames;
    this.setting = setting;
  }
}

// A checked setting, or undefined when the check fails. The error is
// dropped, because its message may include the value it checked.
function checked<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

// Validates the Worker settings before any handler uses its bindings. A Worker has
// no trusted network, so unlike Node it requires the password.
// It also requires an explicit public base URL: Node's default follows
// MUNINN_PORT, which means nothing on a Worker. The checks are the shared
// ones from owner-auth.ts and urls.ts.
export function resolveWorkerConfig(env: WorkerEnv) {
  const legacyNames = legacyEnvNames(env);
  if (legacyNames.length > 0) {
    throw new WorkerConfigError('ARTIFACTS_*', legacyNames);
  }
  const password = checked(() =>
    resolveOwnerPassword({ MUNINN_OWNER_PASSWORD: text(env.MUNINN_OWNER_PASSWORD) }),
  );
  if (password === undefined) {
    throw new WorkerConfigError('MUNINN_OWNER_PASSWORD');
  }
  const baseUrl = text(env.MUNINN_PUBLIC_BASE_URL);
  const publicBaseUrl =
    baseUrl === undefined
      ? undefined
      : checked(() => resolvePublicBaseUrl({ MUNINN_PUBLIC_BASE_URL: baseUrl }));
  if (publicBaseUrl === undefined) {
    throw new WorkerConfigError('MUNINN_PUBLIC_BASE_URL');
  }
  return { password, publicBaseUrl };
}

export type WorkerServices = AppServices & {
  auth: OwnerAuth;
  previewFailures: R2PreviewFailureStore;
  secrets: SecretService;
  publicBaseUrl: string;
  thumbnails: R2ThumbnailStore;
};

// Each invocation uses its own bindings, auth and signing-key cache.
export function createWorkerServices(env: WorkerEnv): WorkerServices {
  const { password, publicBaseUrl } = resolveWorkerConfig(env);
  const auth = createOwnerAuth({
    clientAddressHeader: CLIENT_ADDRESS_HEADER,
    password,
    store: new D1OwnerAuthStore(env.MUNINN_DB),
  });
  const base = createArtifactService(
    new D1ArtifactMetadataStore(env.MUNINN_DB, env.MUNINN_BUCKET),
    new R2ArtifactContentStore(env.MUNINN_BUCKET),
  );
  const thumbnails = new R2ThumbnailStore(env.MUNINN_BUCKET);
  const previewFailures = new R2PreviewFailureStore(env.MUNINN_BUCKET);
  const artifacts = withThumbnails(base, {
    enqueue: async (id, mediaType) => {
      if (!canCapture({ mediaType })) {
        return;
      }
      // The artifact is already committed. A failed send can be recovered
      // by the scheduled backfill without making the agent publish twice.
      try {
        if (!(await previewFailures.isBrowserPaused())) {
          await env.MUNINN_THUMBNAILS.send(id);
        }
      } catch {
        console.error(`Could not queue preview for ${id}. The backfill will retry.`);
      }
    },
    remove: async (id) => {
      try {
        await thumbnails.remove(id);
      } catch {
        console.error(`Could not remove preview for ${id} after deleting its artifact.`);
      }
      try {
        await previewFailures.clear(id);
      } catch {
        console.error(`Could not remove the preview failure record for ${id}.`);
      }
    },
  });
  return {
    artifacts,
    auth,
    mcp: artifacts,
    previewFailures,
    publicBaseUrl,
    secrets: createSecretService({ store: new D1SecretStore(env.MUNINN_DB) }),
    thumbnails,
  };
}
