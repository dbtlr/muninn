import type { BrowserWorker, WorkersLaunchOptions } from '@cloudflare/playwright';
import type { Browser } from 'playwright-core';

import { canCapture, captureThumbnail, MISSES_BEFORE_REPLACING } from './capture.js';
import { closeWhenCreated, ignoreFailure, untilAborted } from './settle.js';
import type { ThumbnailRenderer, ThumbnailTarget } from './types.js';

// The Worker's gallery preview renderer, on Cloudflare Browser
// Rendering through @cloudflare/playwright. It hands each remote browser to
// the shared render rules in capture.ts, which name two launch obligations.
// Browser Rendering meets neither fully, so this records how each gap is
// closed instead:
//
// - No launch-time JavaScript switch. Browser Rendering takes no Chromium
//   flags, so only capture.ts's per-context switch turns scripts off, and a
//   sandboxed srcdoc frame in its own process can run script before that
//   applies. A script that wins that race runs in a browser that holds no
//   owner session cookie and no API key, only signed URLs: the artifact's
//   own, and those of the artifacts its page embeds (the app signs each
//   embed for the view). Each grants a GET of one artifact the author chose
//   to show. Every route on the Worker that changes anything needs the
//   owner's session (`/logout`, `/keys*`, `/secrets/new`), an API key
//   (`/mcp`), or an unguessable token or key (`/s/upload/*`,
//   `/s/download/*`, `/s/*/reveal`). `POST /login` is the only one open to
//   anyone, and it is limited per client address and in total.
//   So the script reaches what an anonymous internet client reaches, and the
//   guardrails below keep it on the app's host.
// - The network fence is hostname-only. Browser Rendering's guardrails are an
//   egress allowlist set when the session is acquired and latched for its
//   life, but they match hostnames, not ports, methods, or paths, and
//   capture.ts's request filter cannot see WebSockets. On workers.dev or on a
//   custom domain bound to this Worker, every port Cloudflare serves for the
//   hostname reaches this same Worker, so admitting every port on the host
//   reaches no other service. A Workers route that shares its hostname with
//   another origin server would expose that origin's GET surface to a script
//   that wins the race, so the supported deploys are a custom domain or
//   workers.dev.
//
// Queue concurrency is one so cold batches do not compete for the launch
// quota. Reuse only a session we acquired with guardrails for this host.
// The account session list may include browsers acquired without guardrails.
// Reconnect only within the same batch. End the session when the batch finishes.
//
// Temporary refusals and lost sessions retry. Ordinary page failures and missed
// deadlines do not trigger queue retries. A disconnect before the deadline
// takes precedence even if the pending page load never settles.

// A slow page can go quiet for the full 15 s render deadline. Keep the
// idle timeout longer so that a stalled page gets per-file backoff before
// Browser Rendering can drop the connection. Batch cleanup ends it sooner.
const KEEP_ALIVE_MS = 30_000;

// Bound each acquire and connect. A stalled reconnect falls back to a
// fresh session. An acquired session that never connects expires on its own.
const ACQUIRE_TIMEOUT_MS = 10_000;

// How long retiring a session waits for the remote browser to take CDP's
// Browser.close before it drops the connection regardless.
const END_SESSION_TIMEOUT_MS = 2000;

// How long a render that failed waits for its browser to report the
// session lost before it takes the failure for the render's own. A remote
// browser that ends mid-render fails the page load (often as a plain
// net::ERR_ABORTED) before Playwright emits `disconnected`; against a real
// browser that came about 200 ms later. An error's message cannot tell the
// two apart: a page or context that closes while the browser stays
// connected fails with the same target-closed message as a lost session.
const LOSS_GRACE_MS = 1000;

// A Browser Rendering browser. @cloudflare/playwright is a fork of
// Playwright, but its Browser type sits behind extensionless relative
// imports that this project's NodeNext resolution cannot follow, so the
// package's connect() returns an unresolved type. This is
// the one place that names that browser as playwright-core's Browser, which
// captureThumbnail takes. @cloudflare/playwright 1.5.0 forks upstream
// Playwright 1.65.2 while playwright-core here is ^1.66, so this assertion
// can hide API drift: capture.ts must use only APIs that 1.65 has.
export type RenderingBrowser = Browser & { sessionId: () => string };

// The parts of @cloudflare/playwright this renderer calls. Injected, so the
// Worker passes the package's own functions and tests pass a fake.
export type BrowserRenderingApi = {
  connect: (binding: BrowserWorker, sessionId: string) => Promise<RenderingBrowser>;
  acquire: (
    binding: BrowserWorker,
    options: WorkersLaunchOptions,
  ) => Promise<{ sessionId: string }>;
};

// The session this batch last acquired: the host, ID, and how many
// renders in a row have passed their deadline on it.
export type SessionMemory = {
  hostname: string | undefined;
  id: string | undefined;
  misses: number;
};

type RendererOptions = {
  api: BrowserRenderingApi;
  binding: BrowserWorker;
  // MUNINN_PUBLIC_BASE_URL: the Worker renders each artifact at its signed
  // URL under this address, so its host is the one the guardrails admit.
  publicBaseUrl: string;
  report: (message: string) => void;
  // Session memory is private to this renderer by default.
  session?: SessionMemory;
  timeoutMs?: number;
};

// A render that could not run because the service refused a launch or lost
// the session. The consumer distinguishes daily exhaustion from short outages.
export class RenderUnavailableError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'RenderUnavailableError';
  }
}

// Cloudflare rejects all launches until the next UTC day.
export class BrowserQuotaError extends RenderUnavailableError {
  readonly attemptedAt: Date;

  constructor(cause: unknown, attemptedAt: Date) {
    super('Daily browser time exhausted', { cause });
    this.name = 'BrowserQuotaError';
    this.attemptedAt = attemptedAt;
  }
}

// An open connection to a session.
type Connection = { browser: RenderingBrowser };

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Settles as `work` does, or rejects with `message` once `ms` pass.
async function within<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  const expiry = new AbortController();
  const timer = setTimeout(() => {
    expiry.abort(new Error(message));
  }, ms);
  try {
    return await untilAborted(work, expiry.signal);
  } finally {
    clearTimeout(timer);
  }
}

// Whether `connection` is disconnected, or reports itself so within `ms`.
// The listener is removed afterwards, so failures on a connection that stays
// up leave nothing attached to it.
async function disconnectsWithin({ browser }: Connection, ms: number): Promise<boolean> {
  if (!browser.isConnected()) {
    return true;
  }
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const onDisconnected = (): void => {
    resolve(true);
  };
  browser.on('disconnected', onDisconnected);
  const timer = setTimeout(() => {
    resolve(false);
  }, ms);
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
    browser.off('disconnected', onDisconnected);
  }
}

// Release a connection even if it arrives after the caller timed out.
async function connectedInTime(
  attempt: Promise<RenderingBrowser>,
  what: string,
): Promise<RenderingBrowser> {
  try {
    return await within(
      attempt,
      ACQUIRE_TIMEOUT_MS,
      `${what} took longer than ${String(ACQUIRE_TIMEOUT_MS)} ms`,
    );
  } catch (error) {
    void closeWhenCreated(attempt);
    throw error;
  }
}

// A stopped browser may never reply. Bound cleanup as well as rendering.
async function disconnect(browser: RenderingBrowser): Promise<void> {
  await ignoreFailure(
    within(browser.close(), END_SESSION_TIMEOUT_MS, 'Browser disconnect timed out'),
  );
}

// Normal close only disconnects. Explicitly end a retired session over CDP.
// If it is unresponsive, Cloudflare still expires it after the keep-alive.
export async function endSession(browser: RenderingBrowser): Promise<void> {
  const closing = (async () => {
    const cdp = await browser.newBrowserCDPSession();
    await cdp.send('Browser.close');
  })();
  await ignoreFailure(
    within(closing, END_SESSION_TIMEOUT_MS, 'Browser.close was not answered in time'),
  );
  await disconnect(browser);
}

// Reuse a guarded session within one batch. Three consecutive missed
// deadlines retire a stuck browser even if its connection is still open.
export function createBrowserRenderingRenderer({
  api,
  binding,
  publicBaseUrl,
  report,
  session = { hostname: undefined, id: undefined, misses: 0 },
  timeoutMs = 15_000,
}: RendererOptions): ThumbnailRenderer {
  const retirements: Promise<void>[] = [];
  const { hostname } = new URL(publicBaseUrl);
  const guardrails = { allowedDomains: [hostname] };
  let opening: Promise<Connection> | undefined;

  async function reconnect(id: string): Promise<RenderingBrowser | undefined> {
    try {
      return await connectedInTime(api.connect(binding, id), 'Reconnecting');
    } catch (error) {
      report(`Browser Rendering session not reconnected, launching another: ${describe(error)}`);
      return undefined;
    }
  }

  async function launch(): Promise<RenderingBrowser> {
    const attemptedAt = new Date();
    let launched: RenderingBrowser;
    try {
      // Separate acquisition allows reconnecting if the socket drops mid-batch.
      const { sessionId } = await within(
        api.acquire(binding, { guardrails, keep_alive: KEEP_ALIVE_MS }),
        ACQUIRE_TIMEOUT_MS,
        'Browser Rendering acquisition timed out',
      );
      launched = await connectedInTime(api.connect(binding, sessionId), 'Connecting');
    } catch (error) {
      // The SDK embeds the HTTP status and response body in the error message.
      // Other 429s (launch rate or concurrency) should still retry promptly.
      if (/code: 429: message: .*browser time limit exceeded for today/iu.test(describe(error))) {
        throw new BrowserQuotaError(error, attemptedAt);
      }
      throw new RenderUnavailableError(`Browser Rendering refused a launch: ${describe(error)}`, {
        cause: error,
      });
    }
    session.hostname = hostname;
    session.id = launched.sessionId();
    session.misses = 0;
    return launched;
  }

  async function open(): Promise<Connection> {
    const remembered = session.hostname === hostname ? session.id : undefined;
    const browser =
      (remembered === undefined ? undefined : await reconnect(remembered)) ?? (await launch());
    return { browser };
  }

  // The open connection, opening one if there is none, with the promise it
  // came from.
  async function connected(): Promise<{ connection: Connection; pending: Promise<Connection> }> {
    opening ??= open();
    const pending = opening;
    try {
      return { connection: await pending, pending };
    } catch (error) {
      forget(pending);
      throw error;
    }
  }

  // As connected(), but a connection that has dropped since the last render
  // is let go and opened again: the remembered session reconnected, or a
  // new one launched.
  async function acquire(): Promise<{ connection: Connection; pending: Promise<Connection> }> {
    const cached = await connected();
    if (cached.connection.browser.isConnected()) {
      return cached;
    }
    forget(cached.pending);
    return connected();
  }

  function forget(pending: Promise<Connection>): void {
    if (opening === pending) {
      opening = undefined;
    }
  }

  function clearSession(): void {
    session.hostname = undefined;
    session.id = undefined;
    session.misses = 0;
  }

  // Ends a session that stopped answering, so the next render reconnects to
  // the remembered session or launches anew. The memory is cleared only
  // when it still names this session, never a newer one.
  function retire(pending: Promise<Connection>, browser: RenderingBrowser): void {
    forget(pending);
    if (session.id === browser.sessionId()) {
      clearSession();
    }
    retirements.push(ignoreFailure(endSession(browser)));
  }

  // Counts a missed deadline against the remembered session, retiring it at
  // the limit. A session no longer remembered is retired at once: nothing
  // will reconnect it, and the next render moves to the remembered one.
  function missed(pending: Promise<Connection>, browser: RenderingBrowser): void {
    if (session.id === browser.sessionId()) {
      session.misses += 1;
      if (session.misses < MISSES_BEFORE_REPLACING) {
        return;
      }
    }
    retire(pending, browser);
  }

  async function render(target: ThumbnailTarget): Promise<Uint8Array | null> {
    if (!canCapture(target)) {
      return null;
    }
    const { connection, pending } = await acquire();
    const { browser } = connection;
    // Distinguish a lost connection during a stalled load from a disconnect
    // caused by retiring the browser after the deadline.
    let dropped = !browser.isConnected();
    const onDrop = (): void => {
      dropped = true;
    };
    browser.on('disconnected', onDrop);
    let missedDeadline = false;
    try {
      return await captureThumbnail(
        browser,
        target,
        { publicBaseUrl, report, timeoutMs },
        {
          missed: () => {
            if (!dropped) {
              missedDeadline = true;
              missed(pending, browser);
            }
          },
          rendered: () => {
            if (session.id === browser.sessionId()) {
              session.misses = 0;
            }
          },
        },
      );
    } catch (error) {
      if (missedDeadline || (!dropped && !(await disconnectsWithin(connection, LOSS_GRACE_MS)))) {
        throw error;
      }
      forget(pending);
      throw new RenderUnavailableError(`Browser Rendering session lost: ${describe(error)}`, {
        cause: error,
      });
    } finally {
      browser.off('disconnected', onDrop);
    }
  }

  // Disconnecting alone leaves Cloudflare billing for an idle browser.
  return {
    close: async () => {
      const pending = opening;
      opening = undefined;
      clearSession();
      if (pending !== undefined) {
        await ignoreFailure(pending.then(({ browser }) => endSession(browser)));
      }
      await Promise.all(retirements);
    },
    render,
  };
}
