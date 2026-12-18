import { resolvePort } from './port.js';

// Read lazily on every call (not cached at module scope) so tests can flip the
// public base URL between cases without a module reset. Owner auth also reads
// it: its origin is an allowed form Origin, and https makes cookies Secure.
// Unset, the base URL follows MUNINN_PORT and goes through the same
// normalization, so one setting moves the listener and the links together. An
// invalid MUNINN_PORT throws the same error as startup. The Worker entry
// passes its own bindings to check the setting before it serves anything.
export function resolvePublicBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw =
    env.MUNINN_PUBLIC_BASE_URL ?? `http://localhost:${String(resolvePort(env.MUNINN_PORT))}`;
  const base = raw.trim();
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw new Error(
      `MUNINN_PUBLIC_BASE_URL must be an absolute HTTP(S) URL, got ${JSON.stringify(raw)}`,
    );
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.hash !== '' ||
    url.password !== '' ||
    url.search !== '' ||
    url.username !== '' ||
    base === ''
  ) {
    throw new Error(
      `MUNINN_PUBLIC_BASE_URL must be an absolute HTTP(S) URL, got ${JSON.stringify(raw)}`,
    );
  }
  return url.toString().replace(/\/+$/u, '');
}

// Whether an Origin header names this server, as the request reached it
// (`requestUrl`) or as a configured public base URL names it (they differ
// behind a proxy). The default base URL is not trusted: it is a guess from
// MUNINN_PORT that knows nothing of the real host or a container's port
// mapping. `null`, from sandboxed artifacts, never matches.
export function isOwnOrigin(origin: string, requestUrl: string): boolean {
  return (
    origin === new URL(requestUrl).origin ||
    (process.env.MUNINN_PUBLIC_BASE_URL !== undefined &&
      origin === new URL(resolvePublicBaseUrl()).origin)
  );
}

// Use the public address in links an agent hands to the owner.
export function buildArtifactUrl(id: string): string {
  return `${resolvePublicBaseUrl()}/a/${id}`;
}

export function buildSecretUploadUrl(uploadToken: string): string {
  return `${resolvePublicBaseUrl()}/s/upload/${uploadToken}`;
}

export function buildSecretDownloadUrl(claimToken: string): string {
  return `${resolvePublicBaseUrl()}/s/download/${claimToken}`;
}

// The fragment keeps the key out of the initial request and the Referer.
// The browser sends it only when the recipient chooses to reveal the secret.
export function buildSecretViewUrl(id: string, key: string): string {
  return `${resolvePublicBaseUrl()}/s/${id}#${key}`;
}
