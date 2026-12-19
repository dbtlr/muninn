import type { Browser } from 'playwright-core';
import { chromium } from 'playwright-core';
import { describe, expect, it, vi } from 'vite-plus/test';

import { captureThumbnail } from './capture.js';
import { createPlaywrightRenderer } from './playwright-renderer.js';
import type { ThumbnailTarget } from './types.js';

const TARGET: ThumbnailTarget = {
  id: 'a1',
  mediaType: 'text/html',
  url: 'https://render.example/a/a1',
};

// How a context's close() behaves: settles, rejects, or never settles.
type CloseBehaviour = 'closes' | 'fails' | 'hangs';

type RouteHandler = (route: {
  abort: (reason: string) => void;
  continue: () => void;
  fulfill: () => void;
  request: () => { method: () => string; url: () => string };
}) => unknown;

// A browser that draws every page or fails every navigation. Keep the
// registered route handler so tests can send requests through it.
function drawingBrowser(
  closing: CloseBehaviour = 'closes',
  { navigation }: { navigation: 'fails' | 'loads' } = { navigation: 'loads' },
): {
  browser: Browser;
  browserCloses: () => number;
  contextCloses: () => number;
  routeRequest: RouteHandler;
} {
  let browserCloses = 0;
  let contextCloses = 0;
  let handler: RouteHandler | undefined;
  const browser = {
    close: async () => {
      browserCloses += 1;
    },
    isConnected: () => true,
    newBrowserCDPSession: async () => ({
      detach: async () => {},
      send: async () => ({ processInfo: [] }),
    }),
    newContext: async () => ({
      close: async () => {
        contextCloses += 1;
        if (closing === 'fails') {
          throw new Error('browserContext.close: Target closed');
        }
        if (closing === 'hangs') {
          await Promise.withResolvers<void>().promise;
        }
      },
      newPage: async () => {
        const listeners: ((response: unknown) => void)[] = [];
        return {
          goto: async (url: string) => {
            if (navigation === 'fails') {
              throw new Error('page.goto: net::ERR_CONNECTION_REFUSED');
            }
            for (const listener of listeners) {
              listener({ ok: () => true, url: () => new URL(url).href });
            }
          },
          on: (_event: string, listener: (response: unknown) => void) => {
            listeners.push(listener);
          },
          screenshot: async () => Uint8Array.of(255, 216, 255),
          setDefaultTimeout: () => {},
        };
      },
      route: async (_pattern: string, handle: RouteHandler) => {
        handler = handle;
      },
    }),
    on: () => {},
  };
  return {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a partial fake of Playwright's Browser
    browser: browser as unknown as Browser,
    browserCloses: () => browserCloses,
    contextCloses: () => contextCloses,
    routeRequest: (route) => handler?.(route),
  };
}

const throwingHooks = {
  missed: vi.fn(),
  rendered: () => {
    throw new Error('rendered hook failed');
  },
};

describe('captureThumbnail', () => {
  it('continues only GET requests on the render origin', async () => {
    const { browser, routeRequest } = drawingBrowser();
    await captureThumbnail(
      browser,
      TARGET,
      { report: () => {}, timeoutMs: 1000 },
      { missed: vi.fn(), rendered: vi.fn() },
    );

    const outcomes: string[] = [];
    const request = async (method: string): Promise<void> => {
      await routeRequest({
        abort: () => outcomes.push(`abort ${method}`),
        continue: () => outcomes.push(`continue ${method}`),
        fulfill: () => outcomes.push(`fulfill ${method}`),
        request: () => ({ method: () => method, url: () => TARGET.url }),
      });
    };
    await request('GET');
    await request('POST');
    await request('PUT');

    expect(outcomes).toEqual(['continue GET', 'abort POST', 'abort PUT']);
  });

  it.each<CloseBehaviour>(['fails', 'hangs'])(
    'returns the preview of a render that finishes when closing its context %s',
    async (closing) => {
      const { browser, contextCloses } = drawingBrowser(closing);

      const bytes = await captureThumbnail(
        browser,
        TARGET,
        { report: () => {}, timeoutMs: 1000 },
        { missed: vi.fn(), rendered: () => {} },
      );

      expect(bytes).toEqual(Uint8Array.of(255, 216, 255));
      expect(contextCloses()).toBe(1);
    },
  );

  it("closes the render's context after a render that finishes", async () => {
    const { browser, contextCloses } = drawingBrowser();

    await captureThumbnail(
      browser,
      TARGET,
      { report: () => {}, timeoutMs: 1000 },
      { missed: vi.fn(), rendered: () => {} },
    );

    expect(contextCloses()).toBe(1);
  });

  it.each<CloseBehaviour>(['closes', 'fails', 'hangs'])(
    "reports a failed render's own error and closes its context when the close %s",
    async (closing) => {
      const { browser, contextCloses } = drawingBrowser(closing, { navigation: 'fails' });
      const hooks = { missed: vi.fn(), rendered: vi.fn() };

      await expect(
        captureThumbnail(browser, TARGET, { report: () => {}, timeoutMs: 1000 }, hooks),
      ).rejects.toThrow('net::ERR_CONNECTION_REFUSED');
      expect(contextCloses()).toBe(1);
      expect(hooks.missed).not.toHaveBeenCalled();
    },
  );

  it("reports the rendered hook's failure when closing the context fails too", async () => {
    const { browser } = drawingBrowser('fails');

    await expect(
      captureThumbnail(browser, TARGET, { report: () => {}, timeoutMs: 1000 }, throwingHooks),
    ).rejects.toThrow('rendered hook failed');
  });

  it("reports the rendered hook's failure without waiting for a close that never settles", async () => {
    const { browser, contextCloses } = drawingBrowser('hangs');

    await expect(
      captureThumbnail(browser, TARGET, { report: () => {}, timeoutMs: 1000 }, throwingHooks),
    ).rejects.toThrow('rendered hook failed');
    expect(contextCloses()).toBe(1);
  });

  it("closes the render's context even when the runtime's rendered hook throws", async () => {
    const { browser, contextCloses } = drawingBrowser();

    await expect(
      captureThumbnail(
        browser,
        TARGET,
        { report: () => {}, timeoutMs: 1000 },
        {
          missed: vi.fn(),
          rendered: () => {
            throw new Error('rendered hook failed');
          },
        },
      ),
    ).rejects.toThrow('rendered hook failed');

    expect(contextCloses()).toBe(1);
  });
});

describe('createPlaywrightRenderer', () => {
  it('counts missed deadlines from the last successful capture before retiring Chromium', async () => {
    const { browser, browserCloses } = drawingBrowser();
    const launches = vi.spyOn(chromium, 'launch').mockResolvedValue(browser);
    const newContext = vi.spyOn(browser, 'newContext');
    const timeoutMs = 1000;
    const renderer = createPlaywrightRenderer({ timeoutMs });
    const missDeadline = async (): Promise<void> => {
      newContext.mockReturnValueOnce(Promise.withResolvers<never>().promise);
      await Promise.all([
        expect(renderer.render(TARGET)).rejects.toThrow(/passed its 1000 ms deadline/u),
        vi.advanceTimersByTimeAsync(timeoutMs),
      ]);
    };

    vi.useFakeTimers();
    try {
      await missDeadline();
      await missDeadline();
      await expect(renderer.render(TARGET)).resolves.toEqual(Uint8Array.of(255, 216, 255));
      await missDeadline();
      expect(launches).toHaveBeenCalledTimes(1);
      expect(browserCloses()).toBe(0);

      await missDeadline();
      expect(browserCloses()).toBe(0);
      await missDeadline();
      expect(browserCloses()).toBe(1);
    } finally {
      vi.useRealTimers();
      launches.mockRestore();
      newContext.mockRestore();
      await renderer.close();
    }
  });
});
