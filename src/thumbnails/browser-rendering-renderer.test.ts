import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  createBrowserRenderingRenderer,
  endSession,
  RenderUnavailableError,
} from './browser-rendering-renderer.js';
import type {
  BrowserRenderingApi,
  RenderingBrowser,
  SessionMemory,
} from './browser-rendering-renderer.js';
import type { ThumbnailTarget } from './types.js';

// A stand-in for @cloudflare/playwright and the Browser Rendering sessions
// behind it: no network, no browser. Each fake browser answers just enough of
// Playwright's API for captureThumbnail to take a screenshot, and records the
// context options and request filter the render installed.

const PUBLIC_BASE_URL = 'https://muninn.example.workers.dev';
const HOST = new URL(PUBLIC_BASE_URL).hostname;
const JPEG = Uint8Array.of(255, 216, 255, 224);

// Playwright's message for a call on a page, context, or browser that has
// closed.
const TARGET_CLOSED = 'Target page, context or browser has been closed';

// How long after a lost session's page load fails Playwright emits
// `disconnected`: about 200 ms against a real browser sent CDP Browser.close.
const DISCONNECT_LAG_MS = 200;

const HTML_TARGET: ThumbnailTarget = {
  id: 'a1',
  mediaType: 'text/html',
  url: `${PUBLIC_BASE_URL}/a/a1?expires=1&signature=s`,
};

type RouteHandler = (route: FakeRoute) => unknown;
type FakeRoute = {
  abort: (reason: string) => void;
  continue: () => void;
  fulfill: (response: { headers?: Record<string, string>; status?: number }) => void;
  request: () => { method: () => string; url: () => string };
};

// What the session's browser does on the next render, until changed:
// - draws: renders the page and takes the screenshot.
// - hangs: the page load never finishes, so the render passes its deadline.
// - hangs, then drops: as hangs, and the session's connection drops while
//   the page load waits, without that load ever settling.
// - disconnects: the connection drops (Playwright emits `disconnected`) as
//   the render creates its context, which then fails with a transport error.
// - loses its target: the remote browser receives CDP Browser.close during
//   the page load, as a real one did in testing. The load fails with
//   net::ERR_ABORTED, closing the context fails with a protocol error, and
//   `disconnected` comes DISCONNECT_LAG_MS after the load fails.
// - closes its page: the page load fails with Playwright's target-closed
//   error because the page closed, while the browser stays connected.
// - fails: the screenshot fails while the browser stays connected.
type Behaviour =
  | 'closes its page'
  | 'disconnects'
  | 'draws'
  | 'fails'
  | 'hangs'
  | 'hangs, then drops'
  | 'loses its target';

type FakeSession = {
  // Each context a render created on this session: its options and the
  // request filter it installed.
  contexts: { options: unknown; route: RouteHandler | undefined }[];
  behaviour: Behaviour;
  // Set once Browser.close ended the session; it can no longer be connected.
  ended: boolean;
  // Whether CDP's Browser.close goes unanswered, as from a stuck browser.
  ignoresBrowserClose: boolean;
  // The connection ignores the request to close.
  closeHangs: boolean;
};

function newSession(): FakeSession {
  return {
    behaviour: 'draws',
    closeHangs: false,
    contexts: [],
    ended: false,
    ignoresBrowserClose: false,
  };
}

// A fake browser's handles for the test: the browser itself, how many times
// its connection was closed, and a way to drop its connection.
type FakeConnection = {
  browser: RenderingBrowser;
  closes: () => number;
  drop: () => void;
  // How many `disconnected` listeners are attached right now.
  listeners: () => number;
};

async function tick(): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, 0);
  await promise;
}

// Closing a connected browser releases the connection and preserves the session.
function fakeConnection(sessionId: string, session: FakeSession): FakeConnection {
  let connected = true;
  let closeCount = 0;
  const onDisconnected = new Set<() => void>();
  const drop = (): void => {
    if (connected) {
      connected = false;
      for (const listener of onDisconnected) {
        listener();
      }
    }
  };
  const markEnded = (): void => {
    session.ended = true;
  };
  const browser = {
    close: vi.fn(async () => {
      closeCount += 1;
      if (session.closeHangs) {
        await Promise.withResolvers<never>().promise;
      }
      await tick();
      drop();
    }),
    isConnected: () => connected,
    newBrowserCDPSession: async () => {
      if (!connected) {
        throw new Error(`browser.newBrowserCDPSession: ${TARGET_CLOSED}`);
      }
      return {
        detach: async () => {},
        send: async (method: string) => {
          if (method === 'Browser.close' && session.ignoresBrowserClose) {
            await Promise.withResolvers<never>().promise;
          }
          if (method === 'Browser.close') {
            markEnded();
            setTimeout(drop, 0);
          }
          return {};
        },
      };
    },
    newContext: async (options: unknown) => {
      if (!connected) {
        throw new Error(`browser.newContext: ${TARGET_CLOSED}`);
      }
      if (session.behaviour === 'disconnects') {
        drop();
        throw new Error('browser.newContext: WebSocket error: connection reset');
      }
      const record: FakeSession['contexts'][number] = { options, route: undefined };
      session.contexts.push(record);
      const { behaviour } = session;
      return {
        close: async () => {
          if (behaviour === 'loses its target') {
            throw new Error(
              'browserContext.close: Protocol error (Target.disposeBrowserContext): Failed to find context with id 7',
            );
          }
        },
        newPage: async () => {
          const listeners: ((response: unknown) => void)[] = [];
          return {
            goto: async (url: string) => {
              if (behaviour === 'hangs' || behaviour === 'hangs, then drops') {
                if (behaviour === 'hangs, then drops') {
                  setTimeout(drop, 0);
                }
                await Promise.withResolvers<never>().promise;
              }
              if (behaviour === 'loses its target') {
                markEnded();
                setTimeout(drop, DISCONNECT_LAG_MS);
                throw new Error(`page.goto: net::ERR_ABORTED at ${url}`);
              }
              if (behaviour === 'closes its page') {
                throw new Error(`page.goto: ${TARGET_CLOSED}`);
              }
              for (const listener of listeners) {
                listener({ ok: () => true, url: () => new URL(url).href });
              }
            },
            locator: () => ({ allTextContents: async () => [] }),
            on: (_event: string, listener: (response: unknown) => void) => {
              listeners.push(listener);
            },
            screenshot: async () => {
              if (behaviour === 'fails') {
                throw new Error(
                  'page.screenshot: Protocol error (Page.captureScreenshot): Unable to capture screenshot',
                );
              }
              return JPEG;
            },
            setContent: async () => {},
            setDefaultTimeout: () => {},
          };
        },
        route: async (_pattern: string, handler: RouteHandler) => {
          record.route = handler;
        },
      };
    },
    off: (event: string, listener: () => void) => {
      if (event === 'disconnected') {
        onDisconnected.delete(listener);
      }
    },
    on: (event: string, listener: () => void) => {
      if (event === 'disconnected') {
        onDisconnected.add(listener);
      }
    },
    sessionId: () => sessionId,
  };
  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a partial fake of Playwright's Browser
    browser: browser as unknown as RenderingBrowser,
    closes: () => closeCount,
    drop,
    listeners: () => onDisconnected.size,
  };
}

// The account's Browser Rendering: sessions by id, the launches and connects
// made, every connection handed out, and an account-wide `sessions()` list
// holding a session this renderer never launched.
function fakeBrowserRendering() {
  const sessions = new Map<string, FakeSession>();
  const connections: FakeConnection[] = [];
  let launchCount = 0;
  const acquireSession = () => {
    launchCount += 1;
    const id = `launched-${String(launchCount)}`;
    sessions.set(id, newSession());
    return { sessionId: id };
  };
  // A connection to the session `sessionId`, as connect() makes.
  const connectSession = (sessionId: string): RenderingBrowser => {
    const session = sessions.get(sessionId);
    if (session === undefined || session.ended) {
      throw new Error(`Unable to connect to browser: code: 404: session ${sessionId}`);
    }
    const connection = fakeConnection(sessionId, session);
    connections.push(connection);
    return connection.browser;
  };
  const api = {
    acquire: vi.fn(
      async (_binding: unknown, _options: Parameters<BrowserRenderingApi['acquire']>[1]) =>
        acquireSession(),
    ),
    connect: vi.fn(async (_binding: unknown, sessionId: string) => connectSession(sessionId)),
    // Never to be called: another Worker on the account may have launched
    // these without guardrails.
    sessions: vi.fn(async () => [{ sessionId: 'someone-elses', startTime: 0 }]),
  } satisfies BrowserRenderingApi & { sessions: unknown };
  sessions.set('someone-elses', newSession());

  function sessionNamed(id: string): FakeSession {
    const found = sessions.get(id);
    if (found === undefined) {
      throw new Error(`Expected session ${id}`);
    }
    return found;
  }

  function connectionAt(index: number): FakeConnection {
    const found = connections[index];
    if (found === undefined) {
      throw new Error(`Expected connection ${String(index)}`);
    }
    return found;
  }

  return { acquireSession, api, connectSession, connectionAt, sessionNamed };
}

const BINDING = { fetch: async () => new Response(null, { status: 500 }) };

function emptyMemory(): SessionMemory {
  return { hostname: undefined, id: undefined, misses: 0 };
}

function renderer(
  api: BrowserRenderingApi,
  session: SessionMemory = emptyMemory(),
  timeoutMs?: number,
): ReturnType<typeof createBrowserRenderingRenderer> {
  return createBrowserRenderingRenderer({
    api,
    binding: BINDING,
    publicBaseUrl: PUBLIC_BASE_URL,
    report: () => {},
    session,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

// The error `promise` rejects with, so a test can check its class.
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject');
}

// Whether `promise` has settled yet.
function settledFlag(promise: Promise<unknown>): () => boolean {
  let settled = false;
  void (async () => {
    try {
      await promise;
    } catch {
      // Settled either way.
    }
    settled = true;
  })();
  return () => settled;
}

// A deadline short enough for tests whose renders hang.
const DEADLINE_MS = 50;

afterEach(() => {
  vi.useRealTimers();
});

describe('createBrowserRenderingRenderer', () => {
  it('launches with guardrails naming only the public host and a keep-alive', async () => {
    const { api } = fakeBrowserRendering();
    const withPort = createBrowserRenderingRenderer({
      api,
      binding: BINDING,
      publicBaseUrl: 'https://muninn.example.com:8443/base',
      report: () => {},
      session: emptyMemory(),
    });

    await withPort.render({ ...HTML_TARGET, url: 'https://muninn.example.com:8443/base/a/a1' });

    expect(api.acquire).toHaveBeenCalledTimes(1);
    expect(api.acquire).toHaveBeenCalledWith(BINDING, {
      guardrails: { allowedDomains: ['muninn.example.com'] },
      keep_alive: 30_000,
    });
  });

  it('shares a browser within a batch and ends it before the next batch', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const memory = emptyMemory();
    const first = renderer(api, memory);

    await expect(first.render(HTML_TARGET)).resolves.toEqual(JPEG);
    await expect(first.render(HTML_TARGET)).resolves.toEqual(JPEG);
    await first.close();
    expect(api.acquire).toHaveBeenCalledTimes(1);
    expect(sessionNamed('launched-1').ended).toBe(true);
    // A later Worker invocation builds a new renderer.
    await expect(renderer(api, memory).render(HTML_TARGET)).resolves.toEqual(JPEG);

    expect(api.acquire).toHaveBeenCalledTimes(2);
    expect(api.connect).toHaveBeenCalledTimes(2);
    expect(api.connect).toHaveBeenLastCalledWith(BINDING, 'launched-2');
  });

  it('acquires fresh guardrails when the public hostname changes', async () => {
    const { api } = fakeBrowserRendering();
    const session = emptyMemory();
    const first = renderer(api, session);
    await first.render(HTML_TARGET);
    await first.close();
    const publicBaseUrl = 'https://second.example';
    const second = createBrowserRenderingRenderer({
      api,
      binding: BINDING,
      publicBaseUrl,
      report: () => {},
      session,
    });
    await second.render({ ...HTML_TARGET, url: `${publicBaseUrl}/a/a1` });
    expect(api.acquire).toHaveBeenLastCalledWith(
      BINDING,
      expect.objectContaining({ guardrails: { allowedDomains: ['second.example'] } }),
    );
    expect(api.connect).toHaveBeenLastCalledWith(BINDING, 'launched-2');
  });

  it('closes the connection and launches afresh on the next render', async () => {
    const { api, connectionAt } = fakeBrowserRendering();
    const closing = renderer(api);
    await closing.render(HTML_TARGET);

    await closing.close();
    expect(connectionAt(0).browser.isConnected()).toBe(false);
    await expect(closing.render(HTML_TARGET)).resolves.toEqual(JPEG);

    expect(api.acquire).toHaveBeenCalledTimes(2);
    expect(api.connect).toHaveBeenCalledTimes(2);
    expect(api.connect).toHaveBeenLastCalledWith(BINDING, 'launched-2');
  });

  it('launches its own session rather than use any other on the account', async () => {
    const { api } = fakeBrowserRendering();

    await renderer(api).render(HTML_TARGET);

    expect(api.sessions).not.toHaveBeenCalled();
    expect(api.connect).toHaveBeenCalledExactlyOnceWith(BINDING, 'launched-1');
    expect(api.acquire).toHaveBeenCalledTimes(1);
  });

  it('launches a fresh session when the remembered one cannot be reconnected', async () => {
    const { api } = fakeBrowserRendering();
    const memory: SessionMemory = { hostname: HOST, id: 'expired', misses: 0 };

    await expect(renderer(api, memory).render(HTML_TARGET)).resolves.toEqual(JPEG);

    expect(api.connect).toHaveBeenCalledWith(BINDING, 'expired');
    expect(api.acquire).toHaveBeenCalledTimes(1);
    expect(memory.id).toBe('launched-1');
  });

  it('distinguishes daily browser exhaustion from a temporary launch refusal', async () => {
    const { api } = fakeBrowserRendering();
    api.acquire.mockRejectedValueOnce(
      new Error(
        'Unable to create new browser: code: 429: message: Browser time limit exceeded for today',
      ),
    );
    await expect(renderer(api).render(HTML_TARGET)).rejects.toHaveProperty(
      'name',
      'BrowserQuotaError',
    );
  });

  it('rejects with RenderUnavailableError when the launch is refused', async () => {
    const { api } = fakeBrowserRendering();
    api.acquire.mockRejectedValueOnce(
      new Error('Unable to create new browser: code: 429: message: Too many requests'),
    );
    const refused = renderer(api);

    await expect(refused.render(HTML_TARGET)).rejects.toHaveProperty(
      'name',
      'RenderUnavailableError',
    );
    // The refusal is not remembered: the next render launches again.
    await expect(refused.render(HTML_TARGET)).resolves.toEqual(JPEG);
  });

  it('reconnects in the same render when the connection dropped between renders', async () => {
    const { api, connectionAt } = fakeBrowserRendering();
    const dropping = renderer(api);
    await dropping.render(HTML_TARGET);
    connectionAt(0).drop();

    await expect(dropping.render(HTML_TARGET)).resolves.toEqual(JPEG);

    expect(api.connect).toHaveBeenCalledTimes(2);
    expect(api.connect).toHaveBeenCalledWith(BINDING, 'launched-1');
    expect(api.acquire).toHaveBeenCalledTimes(1);
  });

  it('launches in the same render when the session ended between renders', async () => {
    const { api, connectionAt, sessionNamed } = fakeBrowserRendering();
    const memory = emptyMemory();
    const dropping = renderer(api, memory);
    await dropping.render(HTML_TARGET);
    // Its keep-alive ran out.
    sessionNamed('launched-1').ended = true;
    connectionAt(0).drop();

    await expect(dropping.render(HTML_TARGET)).resolves.toEqual(JPEG);

    expect(api.acquire).toHaveBeenCalledTimes(2);
    expect(memory.id).toBe('launched-2');
  });

  it('rejects with RenderUnavailableError when a dropped connection cannot be replaced', async () => {
    const { api, connectionAt, sessionNamed } = fakeBrowserRendering();
    const dropping = renderer(api);
    await dropping.render(HTML_TARGET);
    sessionNamed('launched-1').ended = true;
    connectionAt(0).drop();
    api.acquire.mockRejectedValueOnce(
      new Error('Unable to create new browser: code: 429: message: Too many requests'),
    );

    await expect(rejectionOf(dropping.render(HTML_TARGET))).resolves.toBeInstanceOf(
      RenderUnavailableError,
    );
  });

  it('rejects with RenderUnavailableError when the connection drops during a render', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const losing = renderer(api);
    await losing.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'disconnects';

    await expect(rejectionOf(losing.render(HTML_TARGET))).resolves.toBeInstanceOf(
      RenderUnavailableError,
    );

    // The next render does not use the lost connection: it reconnects.
    sessionNamed('launched-1').behaviour = 'draws';
    await expect(losing.render(HTML_TARGET)).resolves.toEqual(JPEG);
    expect(api.connect).toHaveBeenCalledWith(BINDING, 'launched-1');
  });

  it('rejects with RenderUnavailableError when the remote browser closes mid-render', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const losing = renderer(api);
    await losing.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'loses its target';

    const error = await rejectionOf(losing.render(HTML_TARGET));

    expect(error).toBeInstanceOf(RenderUnavailableError);
    // The render's own failure, not the context close that failed after it.
    expect(error).toHaveProperty('message', expect.stringContaining('net::ERR_ABORTED'));
  });

  it('rejects with a plain error when a page closes while the browser stays connected', async () => {
    vi.useFakeTimers();
    const { api, sessionNamed } = fakeBrowserRendering();
    const closing = renderer(api);
    await closing.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'closes its page';

    const rendering = closing.render(HTML_TARGET);
    const failure = rejectionOf(rendering);
    const settled = settledFlag(rendering);
    // It waits a second for the session to report itself lost, no longer.
    await vi.advanceTimersByTimeAsync(999);
    expect(settled()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    const error = await failure;
    expect(error).not.toBeInstanceOf(RenderUnavailableError);
    expect(error).toHaveProperty('message', expect.stringContaining(TARGET_CLOSED));
  });

  it('keeps the connection a render opened after close() when an earlier render loses its own', async () => {
    const { api, connectSession, sessionNamed } = fakeBrowserRendering();
    const losing = renderer(api);
    await losing.render(HTML_TARGET);
    const launched = sessionNamed('launched-1');
    launched.behaviour = 'disconnects';
    // The replacement connects after the earlier render loses its connection.
    api.connect.mockImplementationOnce(async (_binding, sessionId) => {
      await tick();
      launched.behaviour = 'draws';
      return connectSession(sessionId);
    });

    const lost = rejectionOf(losing.render(HTML_TARGET));
    // close() and a replacement render land as the earlier render's
    // connection arrives.
    let replacement: Promise<Uint8Array | null> | undefined;
    queueMicrotask(() => {
      void losing.close();
      replacement = losing.render(HTML_TARGET);
    });

    await expect(lost).resolves.toBeInstanceOf(RenderUnavailableError);
    await expect(replacement).resolves.toEqual(JPEG);
    await expect(losing.render(HTML_TARGET)).resolves.toEqual(JPEG);
    expect(api.connect).toHaveBeenCalledTimes(2);
  });

  it('rejects with a plain error when a render fails on a browser that is still there', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const failing = renderer(api);
    await failing.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'fails';

    const error = await rejectionOf(failing.render(HTML_TARGET));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(RenderUnavailableError);
    expect(error).toHaveProperty('message', expect.stringMatching(/Unable to capture screenshot/u));
  });

  it('leaves no listener on a connection that stays up after renders fail', async () => {
    const { api, connectionAt, sessionNamed } = fakeBrowserRendering();
    const failing = renderer(api);
    await failing.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'fails';

    await rejectionOf(failing.render(HTML_TARGET));
    await rejectionOf(failing.render(HTML_TARGET));

    expect(connectionAt(0).listeners()).toBe(0);
  });

  it('rejects with a plain error when a render passes its deadline', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const slow = renderer(api, emptyMemory(), DEADLINE_MS);
    await slow.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'hangs';

    const error = await rejectionOf(slow.render(HTML_TARGET));

    expect(error).not.toBeInstanceOf(RenderUnavailableError);
    expect(error).toHaveProperty('message', expect.stringMatching(/deadline/u));
  });

  it('retries a dropped connection even if the page load hangs until the deadline', async () => {
    const { api, sessionNamed, connectionAt } = fakeBrowserRendering();
    const memory = emptyMemory();
    const slow = renderer(api, memory, DEADLINE_MS);
    await slow.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'hangs, then drops';

    await expect(slow.render(HTML_TARGET)).rejects.toBeInstanceOf(RenderUnavailableError);
    expect(memory.misses).toBe(0);
    expect(connectionAt(0).listeners()).toBe(0);
  });

  it('retires a session after three renders in a row pass their deadline in a batch', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const memory = emptyMemory();
    const first = renderer(api, memory, DEADLINE_MS);
    await first.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'hangs';
    await expect(first.render(HTML_TARGET)).rejects.toThrow(/deadline/u);
    await expect(first.render(HTML_TARGET)).rejects.toThrow(/deadline/u);
    expect(memory.id).toBe('launched-1');

    const third = await rejectionOf(first.render(HTML_TARGET));

    expect(third).not.toBeInstanceOf(RenderUnavailableError);
    expect(third).toHaveProperty('message', expect.stringMatching(/deadline/u));
    expect(memory).toEqual({ hostname: undefined, id: undefined, misses: 0 });
    // A reconnected browser's close() only drops the connection, so the
    // session itself is ended too.
    await tick();
    expect(sessionNamed('launched-1').ended).toBe(true);
    await expect(first.render(HTML_TARGET)).resolves.toEqual(JPEG);
    expect(api.acquire).toHaveBeenCalledTimes(2);
    expect(memory.id).toBe('launched-2');
  });

  it('drops the connection of a retired session whose Browser.close goes unanswered', async () => {
    vi.useFakeTimers();
    const { api, connectionAt, sessionNamed } = fakeBrowserRendering();
    const slow = renderer(api, emptyMemory(), DEADLINE_MS);
    await slow.render(HTML_TARGET);
    const launched = sessionNamed('launched-1');
    launched.behaviour = 'hangs';
    launched.ignoresBrowserClose = true;
    const missDeadline = async (): Promise<void> => {
      const failure = rejectionOf(slow.render(HTML_TARGET));
      await vi.advanceTimersByTimeAsync(DEADLINE_MS);
      await failure;
    };
    await missDeadline();
    await missDeadline();
    await missDeadline();

    // Retired at the third miss: it waits two seconds for Browser.close,
    // then drops the connection regardless.
    await vi.advanceTimersByTimeAsync(1999);
    expect(connectionAt(0).closes()).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionAt(0).closes()).toBe(1);
  });

  it('finishes ending a session whose Browser.close and close() both go unanswered', async () => {
    vi.useFakeTimers();
    const { connectionAt, connectSession, acquireSession, sessionNamed } = fakeBrowserRendering();
    connectSession(acquireSession().sessionId);
    sessionNamed('launched-1').ignoresBrowserClose = true;
    sessionNamed('launched-1').closeHangs = true;
    let ended = false;
    void (async () => {
      await endSession(connectionAt(0).browser);
      ended = true;
    })();

    await vi.advanceTimersByTimeAsync(3999);
    expect(ended).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(connectionAt(0).closes()).toBe(1);
    expect(ended).toBe(true);
  });

  it('starts the count of missed deadlines over after a render that finishes', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();
    const memory = emptyMemory();
    const slow = renderer(api, memory, DEADLINE_MS);
    await slow.render(HTML_TARGET);
    const launched = sessionNamed('launched-1');

    launched.behaviour = 'hangs';
    await expect(slow.render(HTML_TARGET)).rejects.toThrow(/deadline/u);
    await expect(slow.render(HTML_TARGET)).rejects.toThrow(/deadline/u);
    launched.behaviour = 'draws';
    await expect(slow.render(HTML_TARGET)).resolves.toEqual(JPEG);
    launched.behaviour = 'hangs';
    await expect(slow.render(HTML_TARGET)).rejects.toThrow(/deadline/u);

    expect(memory.id).toBe('launched-1');
    expect(launched.ended).toBe(false);
    expect(api.acquire).toHaveBeenCalledTimes(1);
  });

  it('starts the miss count of a newly launched session at zero', async () => {
    const { api, acquireSession, sessionNamed } = fakeBrowserRendering();
    const memory: SessionMemory = { hostname: HOST, id: 'expired', misses: 2 };
    api.acquire.mockImplementationOnce(async () => {
      const launched = acquireSession();
      sessionNamed('launched-1').behaviour = 'hangs';
      return launched;
    });

    await expect(renderer(api, memory, DEADLINE_MS).render(HTML_TARGET)).rejects.toThrow(
      /deadline/u,
    );

    expect(memory).toEqual({ hostname: HOST, id: 'launched-1', misses: 1 });
  });

  it('retires a session it no longer remembers without forgetting the one it does', async () => {
    const { api, connectionAt, sessionNamed } = fakeBrowserRendering();
    const memory = emptyMemory();
    const slow = renderer(api, memory, DEADLINE_MS);
    await slow.render(HTML_TARGET);
    // The shared test memory now names a newer session.
    memory.id = 'launched-newer';
    sessionNamed('launched-1').behaviour = 'hangs';

    await expect(slow.render(HTML_TARGET)).rejects.toThrow(/deadline/u);

    expect(memory.id).toBe('launched-newer');
    await tick();
    expect(sessionNamed('launched-1').ended).toBe(true);
    expect(connectionAt(0).closes()).toBe(1);
  });

  it('reaches the 15 second render deadline before the browser goes idle', async () => {
    vi.useFakeTimers();
    const { api, sessionNamed, connectionAt } = fakeBrowserRendering();
    const slow = renderer(api);
    await slow.render(HTML_TARGET);
    sessionNamed('launched-1').behaviour = 'hangs';

    // No browser commands while the page load stalls. Simulate the service
    // dropping the connection after the idle timeout requested at launch.
    const idle = api.acquire.mock.calls[0]?.[1].keep_alive;
    setTimeout(connectionAt(0).drop, idle);
    const rendering = slow.render(HTML_TARGET);
    const failure = rejectionOf(rendering);
    const settled = settledFlag(rendering);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(settled()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(failure).resolves.not.toBeInstanceOf(RenderUnavailableError);
    await expect(failure).resolves.toHaveProperty(
      'message',
      expect.stringMatching(/15000 ms deadline/u),
    );
  });

  it('never connects after session acquisition times out', async () => {
    vi.useFakeTimers();
    const { api, acquireSession } = fakeBrowserRendering();
    const late = Promise.withResolvers<{ sessionId: string }>();
    api.acquire.mockImplementationOnce(async () => late.promise);
    const waiting = renderer(api);

    const rendering = waiting.render(HTML_TARGET);
    const failure = rejectionOf(rendering);
    const settled = settledFlag(rendering);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(failure).resolves.toBeInstanceOf(RenderUnavailableError);
    late.resolve(acquireSession());
    await vi.advanceTimersByTimeAsync(1);
    expect(api.connect).not.toHaveBeenCalled();
  });

  it('launches anew when a reconnect does not finish in 10 seconds', async () => {
    vi.useFakeTimers();
    const { api } = fakeBrowserRendering();
    api.connect.mockImplementationOnce(async () => Promise.withResolvers<never>().promise);
    const memory: SessionMemory = { hostname: HOST, id: 'stalled', misses: 0 };

    const rendering = renderer(api, memory).render(HTML_TARGET);
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(rendering).resolves.toEqual(JPEG);
    expect(api.acquire).toHaveBeenCalledTimes(1);
    expect(memory.id).toBe('launched-1');
  });

  it('declines a target that cannot be rendered without starting a session', async () => {
    const { api } = fakeBrowserRendering();

    await expect(
      renderer(api).render({ ...HTML_TARGET, mediaType: 'application/pdf' }),
    ).resolves.toBeNull();

    expect(api.acquire).not.toHaveBeenCalled();
  });

  it('renders under the shared rules: scripts off, only GETs to the render origin', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();

    await renderer(api).render(HTML_TARGET);

    const context = sessionNamed('launched-1').contexts[0];
    expect(context?.options).toMatchObject({ javaScriptEnabled: false });
    const outcomes: string[] = [];
    const route = (method: string, url: string): FakeRoute => ({
      abort: () => outcomes.push(`abort ${method} ${url}`),
      continue: () => outcomes.push(`continue ${method} ${url}`),
      fulfill: () => outcomes.push(`fulfill ${method} ${url}`),
      request: () => ({ method: () => method, url: () => url }),
    });
    await context?.route?.(route('GET', `${PUBLIC_BASE_URL}/assets/app.css`));
    await context?.route?.(route('POST', `${PUBLIC_BASE_URL}/mcp`));
    await context?.route?.(route('GET', 'https://elsewhere.example/x.png'));

    expect(outcomes).toEqual([
      `continue GET ${PUBLIC_BASE_URL}/assets/app.css`,
      `abort POST ${PUBLIC_BASE_URL}/mcp`,
      'abort GET https://elsewhere.example/x.png',
    ]);
  });

  it('loads an embed under the public base URL from the render origin', async () => {
    const { api, sessionNamed } = fakeBrowserRendering();

    await renderer(api).render({ ...HTML_TARGET, url: 'https://render.example/a/a1' });

    const redirects: unknown[] = [];
    await sessionNamed('launched-1').contexts[0]?.route?.({
      abort: () => redirects.push('aborted'),
      continue: () => redirects.push('continued'),
      fulfill: (response) => redirects.push(response),
      request: () => ({ method: () => 'GET', url: () => `${PUBLIC_BASE_URL}/a/a2?expires=1` }),
    });

    expect(redirects).toEqual([
      { headers: { Location: 'https://render.example/a/a2?expires=1' }, status: 302 },
    ]);
  });
});
