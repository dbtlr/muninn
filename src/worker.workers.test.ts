import {
  applyD1Migrations,
  createExecutionContext,
  createScheduledController,
  waitOnExecutionContext,
} from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { z } from 'zod';

import { LOGIN_ATTEMPT_LIMIT } from './auth/owner-auth.js';
import { D1SecretStore } from './data/d1-secret-store.js';
import { emptyBucket } from './data/r2-bucket.test-support.js';
import { mcpCall, toolResponseSchema } from './mcp/http.test-support.js';
import { ownerToAgentContract } from './secrets/owner-to-agent.test-support.js';
import { createSecretService } from './secrets/service.js';
import {
  BrowserQuotaError,
  createBrowserRenderingRenderer,
  RenderUnavailableError,
} from './thumbnails/browser-rendering-renderer.js';
import { currentLookVersion, UNRECORDED_LOOK_VERSION } from './thumbnails/look.js';
import type { ThumbnailRenderer } from './thumbnails/types.js';
import type { WorkerEnv } from './worker-services.js';
import { createWorkerServices } from './worker-services.js';
import worker from './worker.js';

vi.mock(import('./thumbnails/browser-rendering-renderer.js'), async (importOriginal) => ({
  ...(await importOriginal()),
  createBrowserRenderingRenderer: vi.fn(),
}));

// The renderer above is a fake, so the queue handler's lazy import of
// @cloudflare/playwright is never used. Loading the real module in workerd
// takes seconds on CI and pushed the first queue test past its timeout.
vi.mock(import('@cloudflare/playwright'), () => ({ acquire: vi.fn(), connect: vi.fn() }));

function mockRenderer() {
  const renderer = { close: vi.fn(async () => {}), render: vi.fn<ThumbnailRenderer['render']>() };
  vi.mocked(createBrowserRenderingRenderer).mockReturnValueOnce(renderer);
  return renderer;
}

function message(body: string) {
  return { ack: vi.fn(), body, retry: vi.fn() };
}

// The Worker entry as Cloudflare calls it: the default export's fetch and
// queue and scheduled handlers, with the test bindings from vite.config.ts plus a stub
// Static Assets fetcher. The public base URL here matches the binding, which
// workerd also copies into process.env, where the shared app reads it.
const BASE_URL = env.MUNINN_PUBLIC_BASE_URL;
const PASSWORD = env.MUNINN_OWNER_PASSWORD;
const SESSION_COOKIE = 'artifacts_session';

const TABLES = [
  'api_keys',
  'artifact_embed_templates',
  'artifact_renderings',
  'artifacts',
  'login_attempts',
  'owner_sessions',
  'secret_claims',
  'secret_upload_slots',
  'secrets',
];

beforeEach(async () => {
  await applyD1Migrations(env.MUNINN_DB, env.TEST_MIGRATIONS);
  await Promise.all(TABLES.map((table) => env.MUNINN_DB.prepare(`DELETE FROM ${table}`).run()));
  await emptyBucket(env.MUNINN_BUCKET);
});

// Files the stub serves, by the path Static Assets would look up.
const ASSET_FILES: Record<string, string> = {
  '/app.css': 'body{}',
  '/apple-touch-icon.png': 'touch icon bytes',
  '/favicon-32.png': 'png icon bytes',
  '/favicon.svg': '<svg/>',
};

function stubAssets() {
  const requested: string[] = [];
  return {
    fetch: (request: Request) => {
      const { pathname } = new URL(request.url);
      requested.push(pathname);
      const body = ASSET_FILES[pathname];
      return Promise.resolve(
        body === undefined ? new Response('stub miss', { status: 404 }) : new Response(body),
      );
    },
    requested,
  };
}

// HTTP requests only enqueue. Queue tests supply a renderer with no external I/O.
const NO_BROWSER = {
  fetch: () => {
    throw new Error('Browser Rendering is not available in tests');
  },
};

function workerEnv(overrides: Partial<Record<string, unknown>> = {}): WorkerEnv {
  return {
    ...env,
    ASSETS: stubAssets(),
    BROWSER: NO_BROWSER,
    MUNINN_THUMBNAILS: queueBinding(),
    ...overrides,
  };
}

async function call(path: string, init: RequestInit = {}, testEnv = workerEnv()) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(new Request(`${BASE_URL}${path}`, init), testEnv, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

function loginRequest(password: string, headers: Record<string, string> = {}): RequestInit {
  return {
    body: new URLSearchParams({ password }).toString(),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: BASE_URL,
      ...headers,
    },
    method: 'POST',
  };
}

async function logIn(testEnv = workerEnv()): Promise<string> {
  const res = await call('/login', loginRequest(PASSWORD), testEnv);
  expect(res.status).toBe(303);
  const token = new RegExp(`${SESSION_COOKIE}=([^;]+)`, 'u').exec(
    res.headers.get('set-cookie') ?? '',
  )?.[1];
  expect(token).toBeDefined();
  return `${SESSION_COOKIE}=${token ?? ''}`;
}

const addedArtifactSchema = z.object({ id: z.string(), url: z.string() });

describe('worker configuration', () => {
  it.each([
    ['a missing owner password', { MUNINN_OWNER_PASSWORD: undefined }, 'MUNINN_OWNER_PASSWORD'],
    ['a blank owner password', { MUNINN_OWNER_PASSWORD: '   ' }, 'MUNINN_OWNER_PASSWORD'],
    [
      'a short owner password',
      { MUNINN_OWNER_PASSWORD: 'fifteen-chars!!' },
      'MUNINN_OWNER_PASSWORD',
    ],
    ['a missing public base URL', { MUNINN_PUBLIC_BASE_URL: undefined }, 'MUNINN_PUBLIC_BASE_URL'],
    [
      'an invalid public base URL',
      { MUNINN_PUBLIC_BASE_URL: 'muninn.example' },
      'MUNINN_PUBLIC_BASE_URL',
    ],
    ['a legacy variable', { ARTIFACTS_OWNER_PASSWORD: PASSWORD }, 'ARTIFACTS_OWNER_PASSWORD'],
  ])('answers every request with a plain-text 500 for %s', async (_case, overrides, setting) => {
    const testEnv = workerEnv(overrides);

    const responses = await Promise.all(
      ['/', '/login', '/assets/app.css', '/mcp'].map(async (path) => call(path, {}, testEnv)),
    );

    for (const res of responses) {
      expect(res.status).toBe(500);
      expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8');
    }
    const bodies = await Promise.all(responses.map(async (res) => res.text()));
    for (const body of bodies) {
      expect(body).toContain(setting);
      expect(body).not.toContain('<');
      expect(body).not.toContain('unset it');
    }
  });

  it('does not echo an invalid public base URL, which may hold credentials', async () => {
    const res = await call(
      '/',
      {},
      workerEnv({ MUNINN_PUBLIC_BASE_URL: 'https://user:pass@muninn.example/?token=1' }),
    );

    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).toContain('MUNINN_PUBLIC_BASE_URL');
    expect(body).not.toContain('user:pass');
    expect(body).not.toContain('token');
  });

  it('refuses to run the scheduled sweep when misconfigured', async () => {
    const ctx = createExecutionContext();

    await expect(
      worker.scheduled(
        createScheduledController(),
        workerEnv({ MUNINN_OWNER_PASSWORD: undefined }),
        ctx,
      ),
    ).rejects.toThrow(/MUNINN_OWNER_PASSWORD/u);
  });
});

describe('worker owner auth', () => {
  it('sends a request without a session to the login form', async () => {
    const res = await call('/');

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^\/login/u);
  });

  it('serves the viewer to a session as an unframeable page', async () => {
    const testEnv = workerEnv();
    const { artifacts } = createWorkerServices(testEnv);
    const image = await artifacts.createArtifact({
      content: Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
      description: 'Viewer',
      filename: 'tower.png',
      mediaType: 'image/png',
      project: 'test',
      title: 'Tower',
    });
    const text = await artifacts.createArtifact({
      content: new TextEncoder().encode('notes'),
      description: 'Notes',
      mediaType: 'text/plain',
      project: 'test',
      title: 'Notes',
    });
    const page = await artifacts.createArtifact({
      content: new TextEncoder().encode('<h1>Page</h1>'),
      description: 'Page',
      mediaType: 'text/html',
      project: 'test',
      title: 'Page',
    });
    const cookie = await logIn(testEnv);
    const session = { headers: { Cookie: cookie } };

    const viewer = await call(`/view/${image.id}`, session, testEnv);
    const pageViewer = await call(`/view/${page.id}`, session, testEnv);
    const framedPage = await call(`/a/${page.id}?viewer`, session, testEnv);
    const missing = await call('/view/nope', session, testEnv);
    const other = await call(`/view/${text.id}`, session, testEnv);
    const raw = await call(`/a/${image.id}`, session, testEnv);

    expect(viewer.status).toBe(200);
    expect(viewer.headers.get('x-frame-options')).toBe('DENY');
    expect(viewer.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(missing.status).toBe(404);
    expect(other.status).toBe(200);
    expect(other.headers.get('x-frame-options')).toBe('DENY');
    await expect(other.text()).resolves.toMatch(/<pre class="reading-text[^"]*">notes<\/pre>/u);
    expect(raw.headers.get('content-disposition')).toMatch(/^inline;/u);
    expect(pageViewer.status).toBe(200);
    expect(pageViewer.headers.get('x-frame-options')).toBe('DENY');
    await expect(pageViewer.text()).resolves.toMatch(
      new RegExp(`<iframe[^>]*src="/a/${page.id}\\?viewer"[^>]*sandbox=`, 'u'),
    );
    expect(framedPage.headers.get('x-frame-options')).toBeNull();
    expect(framedPage.headers.get('content-security-policy')).toMatch(/^sandbox /u);
  });

  it('logs in with the password and then serves the gallery', async () => {
    const cookie = await logIn();

    const res = await call('/', { headers: { Cookie: cookie } });

    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toContain('Muninn');
  });

  it('counts login attempts per CF-Connecting-IP address', async () => {
    const testEnv = workerEnv();
    const wrong = await Promise.all(
      Array.from({ length: LOGIN_ATTEMPT_LIMIT }, async () =>
        call(
          '/login',
          loginRequest('the wrong password', { 'CF-Connecting-IP': '203.0.113.1' }),
          testEnv,
        ),
      ),
    );
    expect(wrong.map((res) => res.status)).toEqual(Array(LOGIN_ATTEMPT_LIMIT).fill(401));

    const limited = await call(
      '/login',
      loginRequest(PASSWORD, { 'CF-Connecting-IP': '203.0.113.1' }),
      testEnv,
    );
    const other = await call(
      '/login',
      loginRequest(PASSWORD, { 'CF-Connecting-IP': '203.0.113.2' }),
      testEnv,
    );

    expect(limited.status).toBe(429);
    expect(other.status).toBe(303);
  });

  it('ignores MUNINN_CLIENT_ADDRESS_HEADER and still counts by CF-Connecting-IP', async () => {
    const testEnv = workerEnv({ MUNINN_CLIENT_ADDRESS_HEADER: 'X-Client' });
    await Promise.all(
      Array.from({ length: LOGIN_ATTEMPT_LIMIT }, async () =>
        call(
          '/login',
          loginRequest('the wrong password', {
            'CF-Connecting-IP': '203.0.113.1',
            'X-Client': 'client-a',
          }),
          testEnv,
        ),
      ),
    );

    const sameAddress = await call(
      '/login',
      loginRequest(PASSWORD, { 'CF-Connecting-IP': '203.0.113.1', 'X-Client': 'client-b' }),
      testEnv,
    );
    const otherAddress = await call(
      '/login',
      loginRequest(PASSWORD, { 'CF-Connecting-IP': '203.0.113.2', 'X-Client': 'client-a' }),
      testEnv,
    );

    expect(sameAddress.status).toBe(429);
    expect(otherAddress.status).toBe(303);
  });
});

describe('worker MCP', () => {
  ownerToAgentContract({ baseUrl: BASE_URL, logIn, request: call });

  it('refuses a request without an API key', async () => {
    const res = await call(
      '/mcp',
      mcpCall('tools/call', { arguments: {}, name: 'list_artifacts' }),
    );

    expect(res.status).toBe(401);
  });

  it('creates a Markdown artifact with an API key and serves its rendering', async () => {
    const testEnv = workerEnv();
    const { key } = await createWorkerServices(testEnv).auth.createApiKey('workers test');
    const bearer = { Authorization: `Bearer ${key}` };

    const initialized = await call(
      '/mcp',
      mcpCall(
        'initialize',
        {
          capabilities: {},
          clientInfo: { name: 'workers-test', version: '0' },
          protocolVersion: '2025-03-26',
        },
        bearer,
      ),
      testEnv,
    );
    expect(initialized.status).toBe(200);

    const added = await call(
      '/mcp',
      mcpCall(
        'tools/call',
        {
          arguments: {
            content: '# Hello from D1\n\nStored in **R2**.',
            description: 'Worker entry test',
            mediaType: 'text/markdown',
            project: 'workers',
            title: 'Worker Markdown',
          },
          name: 'add_artifact',
        },
        bearer,
      ),
      testEnv,
    );
    expect(added.status).toBe(200);
    const { result } = toolResponseSchema.parse(await added.json());
    expect(result.isError).toBeUndefined();
    const { id, url } = addedArtifactSchema.parse(JSON.parse(result.content[0]?.text ?? '{}'));
    // The shared app reads the base URL from process.env, which workerd fills
    // from the same bindings.
    expect(url).toBe(`${BASE_URL}/a/${id}`);

    const cookie = await logIn(testEnv);
    const page = await call(`/a/${id}`, { headers: { Cookie: cookie } }, testEnv);

    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Hello from D1</h1>');
    expect(html).toContain('<strong>R2</strong>');
  });
});

describe('worker static files', () => {
  it('serves /assets/* from Static Assets without the prefix, before auth', async () => {
    const assets = stubAssets();

    const res = await call('/assets/app.css', {}, workerEnv({ ASSETS: assets }));

    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toBe('body{}');
    expect(assets.requested).toEqual(['/app.css']);
  });

  it.each([
    ['/favicon.ico', '/favicon-32.png', 'png icon bytes'],
    ['/favicon.svg', '/favicon.svg', '<svg/>'],
    ['/apple-touch-icon.png', '/apple-touch-icon.png', 'touch icon bytes'],
  ])('serves %s from the %s asset', async (path, file, body) => {
    const assets = stubAssets();

    const res = await call(path, {}, workerEnv({ ASSETS: assets }));

    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toBe(body);
    expect(assets.requested).toEqual([file]);
  });

  it.each(['POST', 'PUT', 'DELETE'])(
    'falls through to the app for a %s, without asking Static Assets',
    async (method) => {
      const assets = stubAssets();

      const res = await call(
        '/assets/app.css',
        { headers: { Origin: BASE_URL }, method },
        workerEnv({ ASSETS: assets }),
      );

      expect(assets.requested).toEqual([]);
      expect(res.status).toBe(404);
    },
  );

  it('falls through to the app when Static Assets has no such file', async () => {
    const assets = stubAssets();

    const res = await call('/assets/missing.js', {}, workerEnv({ ASSETS: assets }));

    expect(assets.requested).toEqual(['/missing.js']);
    expect(res.status).toBe(404);
    await expect(res.text()).resolves.not.toBe('stub miss');
  });
});

describe('worker scheduled handler', () => {
  it('removes an expired secret', async () => {
    const longAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await createSecretService({
      now: () => longAgo,
      store: new D1SecretStore(env.MUNINN_DB),
    }).create({ content: new TextEncoder().encode('stale'), label: 'Old', ttlSeconds: 3600 });
    const ctx = createExecutionContext();

    await worker.scheduled(createScheduledController(), workerEnv(), ctx);
    await waitOnExecutionContext(ctx);

    const { results } = await env.MUNINN_DB.prepare('SELECT id FROM secrets').all();
    expect(results).toEqual([]);
  });

  it('keeps a live secret and the API keys', async () => {
    const testEnv = workerEnv();
    const { id } = await createSecretService({ store: new D1SecretStore(env.MUNINN_DB) }).create({
      content: new TextEncoder().encode('live'),
      label: 'Live',
    });
    await createWorkerServices(testEnv).auth.createApiKey('kept key');
    const ctx = createExecutionContext();

    await worker.scheduled(createScheduledController(), testEnv, ctx);
    await waitOnExecutionContext(ctx);

    const secrets = await env.MUNINN_DB.prepare('SELECT id FROM secrets').all();
    const keys = await env.MUNINN_DB.prepare('SELECT name FROM api_keys').all();
    expect(secrets.results).toEqual([{ id }]);
    expect(keys.results).toEqual([{ name: 'kept key' }]);
  });
});

function queueBinding() {
  return {
    send: vi.fn(async (_id: string) => {}),
    sendBatch: vi.fn(async (_messages: { body: string }[]) => {}),
  };
}

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

async function publishImage(testEnv: WorkerEnv) {
  const { key } = await createWorkerServices(testEnv).auth.createApiKey('image test');
  const headers = { Authorization: `Bearer ${key}` };
  const added = await call(
    '/mcp',
    mcpCall(
      'tools/call',
      {
        arguments: {
          contentBase64: PNG,
          description: 'Image preview',
          filename: 'star.png',
          mediaType: 'image/png',
          project: 'test',
          title: 'Star',
        },
        name: 'add_artifact',
      },
      headers,
    ),
    testEnv,
  );
  const { result } = toolResponseSchema.parse(await added.json());
  expect(result.isError).toBeUndefined();
  return { ...addedArtifactSchema.parse(JSON.parse(result.content[0]?.text ?? '{}')), headers };
}

async function publishMarkdown(testEnv: WorkerEnv): Promise<string> {
  const { id } = await createWorkerServices(testEnv).artifacts.createArtifact({
    content: new TextEncoder().encode('# Notes'),
    description: 'Markdown preview',
    filename: 'notes.md',
    mediaType: 'text/markdown',
    project: 'test',
    title: 'Notes',
  });
  return id;
}

// Writes a failure record as the consumer stores it, with a chosen retry time.
async function putFailure(id: string, failures: number, retryAt: Date) {
  await env.MUNINN_BUCKET.put(`thumb-failures/${id}`, new Uint8Array(), {
    customMetadata: { failures: String(failures), retryAt: retryAt.toISOString() },
  });
}

// One scheduled scan, then one queue delivery of whatever it sent, with a
// fresh fake renderer set up by `arrange`. Returns how many pages it opened.
async function scanAndDrain(
  queue: ReturnType<typeof queueBinding>,
  testEnv: WorkerEnv,
  arrange: (fake: ReturnType<typeof mockRenderer>) => void,
): Promise<number> {
  queue.sendBatch.mockClear();
  await worker.scheduled(createScheduledController(), testEnv, createExecutionContext());
  const sent = queue.sendBatch.mock.calls.flatMap(([batch]) => batch.map((m) => m.body));
  const fake = mockRenderer();
  arrange(fake);
  await worker.queue({ messages: sent.map((body) => message(body)) }, testEnv);
  return fake.render.mock.calls.length;
}

describe('Worker gallery previews', () => {
  it('queues only the id on publication and drops the stored preview on removal', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const { id, headers } = await publishImage(testEnv);

    expect(queue.send).toHaveBeenCalledExactlyOnceWith(id);
    await env.MUNINN_BUCKET.put(`thumbs/${id}.jpg`, Uint8Array.of(1));
    await call(
      '/mcp',
      mcpCall('tools/call', { arguments: { id }, name: 'remove_artifact' }, headers),
      testEnv,
    );
    await expect(env.MUNINN_BUCKET.head(`thumbs/${id}.jpg`)).resolves.toBeNull();
  });

  it('keeps the image available when the queue refuses a send', async () => {
    const queue = queueBinding();
    queue.send.mockRejectedValueOnce(new Error('queue offline'));
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const { id } = await publishImage(testEnv);
    expect(queue.send).toHaveBeenCalledOnce();
    const headers = { Cookie: await logIn(testEnv) };
    const image = await call(`/a/${id}`, { headers }, testEnv);
    expect(image.status).toBe(200);
    expect(btoa(String.fromCharCode(...new Uint8Array(await image.arrayBuffer())))).toBe(PNG);
    const thumb = await call(`/a/${id}/thumb`, { headers }, testEnv);
    expect(thumb.headers.get('Content-Type')).toContain('image/svg+xml');
  });

  it('turns an image placeholder into a JPEG using a fresh signed read and ignores redelivery', async () => {
    const testEnv = workerEnv();
    const { id } = await publishImage(testEnv);
    const headers = { Cookie: await logIn(testEnv) };
    const thumb = () => call(`/a/${id}/thumb`, { headers }, testEnv);
    expect((await thumb()).headers.get('Content-Type')).toContain('image/svg+xml');
    const bytes = Uint8Array.of(255, 216, 255, 224);
    const fake = mockRenderer();
    fake.render.mockImplementation(async (target) => {
      expect(target.id).toBe(id);
      expect(target.mediaType).toBe('image/png');
      const url = new URL(target.url);
      expect(url.origin).toBe(BASE_URL);
      expect(url.searchParams.has('signature')).toBe(true);
      const source = await call(url.pathname + url.search, {}, testEnv);
      expect(source.status).toBe(200);
      expect(source.headers.get('Content-Type')).toBe('image/png');
      return bytes;
    });
    const first = message(id);
    const duplicate = message(id);
    await worker.queue({ messages: [first, duplicate] }, testEnv);
    expect(first.ack).toHaveBeenCalledOnce();
    expect(duplicate.ack).toHaveBeenCalledOnce();
    expect(fake.render).toHaveBeenCalledOnce();
    expect(fake.close).toHaveBeenCalledOnce();
    const response = await thumb();
    expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('skips removed artifacts and discards previews removed during capture', async () => {
    const testEnv = workerEnv();
    const removed = await publishImage(testEnv);
    const live = await publishImage(testEnv);
    const { artifacts, thumbnails } = createWorkerServices(testEnv);
    await artifacts.removeArtifact(removed.id);
    const fake = mockRenderer();
    fake.render.mockImplementation(async () => {
      await artifacts.removeArtifact(live.id);
      return Uint8Array.of(1);
    });
    await worker.queue({ messages: [message(removed.id), message(live.id)] }, testEnv);
    expect(fake.render).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: live.id }));
    await expect(thumbnails.lookVersion(live.id)).resolves.toBeNull();
  });

  it('retries only unavailable renders and continues the batch after a decline or bad page', async () => {
    const testEnv = workerEnv();
    const images = await Promise.all(Array.from({ length: 4 }, () => publishImage(testEnv)));
    const messages = images.map(({ id }) => message(id));
    const fake = mockRenderer();
    fake.render
      .mockRejectedValueOnce(new RenderUnavailableError('rate limited'))
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('bad page'))
      .mockResolvedValueOnce(Uint8Array.of(42));
    await worker.queue({ messages }, testEnv);
    expect(messages.map((m) => m.retry.mock.calls.length)).toEqual([1, 0, 0, 0]);
    expect(messages.map((m) => m.ack.mock.calls.length)).toEqual([0, 1, 1, 1]);
    expect(fake.close).toHaveBeenCalledOnce();
    const { previewFailures, thumbnails } = createWorkerServices(testEnv);
    const stored = await Promise.all(messages.map((m) => thumbnails.lookVersion(m.body)));
    expect(stored.map((look) => look !== null)).toEqual([false, false, false, true]);
    // An unavailable browser is an outage, not a failure of this file.
    await expect(
      Promise.all(messages.map((m) => previewFailures.isWaiting(m.body))),
    ).resolves.toEqual([false, true, true, false]);
  });

  it('pauses all preview work on daily exhaustion and catches up after midnight UTC', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-22T23:30:00Z'));
      const queue = queueBinding();
      const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
      const ready = await publishImage(testEnv);
      const pending = await publishImage(testEnv);
      const other = await publishImage(testEnv);
      const fake = mockRenderer();
      fake.render
        .mockResolvedValueOnce(Uint8Array.of(42))
        .mockRejectedValueOnce(new BrowserQuotaError(new Error('daily limit'), new Date()));
      const messages = [ready.id, pending.id, pending.id, other.id].map(message);
      await worker.queue({ messages }, testEnv);
      expect(fake.render).toHaveBeenCalledTimes(2);
      expect(fake.close).toHaveBeenCalledOnce();
      for (const m of messages) {
        expect(m.ack).toHaveBeenCalledOnce();
        expect(m.retry).not.toHaveBeenCalled();
      }

      queue.send.mockClear();
      const uploaded = await publishImage(testEnv);
      expect(queue.send).not.toHaveBeenCalled();
      const duplicate = message(other.id);
      const launches = vi.mocked(createBrowserRenderingRenderer).mock.calls.length;
      await worker.queue({ messages: [duplicate] }, testEnv);
      expect(duplicate.ack).toHaveBeenCalledOnce();
      expect(duplicate.retry).not.toHaveBeenCalled();
      expect(createBrowserRenderingRenderer).toHaveBeenCalledTimes(launches);
      const scan = () =>
        worker.scheduled(createScheduledController(), testEnv, createExecutionContext());
      await scan();
      vi.setSystemTime(new Date('2026-12-22T23:59:59Z'));
      await scan();
      expect(queue.sendBatch).not.toHaveBeenCalled();

      vi.setSystemTime(new Date('2026-12-23T00:00:00Z'));
      await scan();
      const ids = queue.sendBatch.mock.calls.flatMap(([batch]) => batch.map((m) => m.body));
      expect(ids.toSorted()).toEqual([pending.id, other.id, uploaded.id].toSorted());
      const recovered = mockRenderer();
      recovered.render.mockResolvedValue(Uint8Array.of(42));
      await worker.queue({ messages: ids.map(message) }, testEnv);
      expect(recovered.render).toHaveBeenCalledTimes(3);
      queue.sendBatch.mockClear();
      await scan();
      expect(queue.sendBatch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders a file that keeps failing once across scheduled scans while it waits', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    await publishImage(testEnv);
    let renders = 0;
    for (let scan = 0; scan < 3; scan += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each scan sees the previous one's record
      renders += await scanAndDrain(queue, testEnv, (fake) =>
        fake.render.mockRejectedValue(new Error('Thumbnail render passed its 15000 ms deadline')),
      );
    }
    expect(renders).toBe(1);
  });

  it('renders a declined file once across scheduled scans while it waits', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    await publishImage(testEnv);
    let renders = 0;
    for (let scan = 0; scan < 2; scan += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each scan sees the previous one's record
      renders += await scanAndDrain(queue, testEnv, (fake) => fake.render.mockResolvedValue(null));
    }
    expect(renders).toBe(1);
  });

  it('opens a page once for queued copies of a failing file and acknowledges every copy', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const { id } = await publishImage(testEnv);
    for (let scan = 0; scan < 3; scan += 1) {
      // oxlint-disable-next-line no-await-in-loop -- scans run one after another
      await worker.scheduled(createScheduledController(), testEnv, createExecutionContext());
    }
    const copies = queue.sendBatch.mock.calls.flatMap(([batch]) => batch.map((m) => m.body));
    expect(copies).toEqual([id, id, id]);

    const fake = mockRenderer();
    fake.render.mockRejectedValue(new Error('bad page'));
    const messages = copies.map((body) => message(body));
    await worker.queue({ messages }, testEnv);

    expect(fake.render).toHaveBeenCalledOnce();
    expect(messages.map((m) => m.ack.mock.calls.length)).toEqual([1, 1, 1]);
    expect(messages.map((m) => m.retry.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it('tries a failing file again once its wait has passed and then waits longer', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const { id } = await publishImage(testEnv);
    await putFailure(id, 1, new Date(Date.now() - 1000));

    const renders = await scanAndDrain(queue, testEnv, (fake) =>
      fake.render.mockRejectedValue(new Error('bad page')),
    );

    expect(renders).toBe(1);
    const record = await env.MUNINN_BUCKET.head(`thumb-failures/${id}`);
    expect(record?.customMetadata?.failures).toBe('2');
    await expect(createWorkerServices(testEnv).previewFailures.isWaiting(id)).resolves.toBe(true);
  });

  it('forgets the failures of a file once its preview is stored', async () => {
    const testEnv = workerEnv();
    const { id } = await publishImage(testEnv);
    await putFailure(id, 3, new Date(Date.now() - 1000));
    const fake = mockRenderer();
    fake.render.mockResolvedValue(Uint8Array.of(42));

    await worker.queue({ messages: [message(id)] }, testEnv);

    await expect(createWorkerServices(testEnv).thumbnails.lookVersion(id)).resolves.not.toBeNull();
    await expect(env.MUNINN_BUCKET.head(`thumb-failures/${id}`)).resolves.toBeNull();
  });

  it('drops the failure record when its artifact is removed, even during a render', async () => {
    const testEnv = workerEnv();
    const removed = await publishImage(testEnv);
    const removedDuringRender = await publishImage(testEnv);
    const { artifacts, previewFailures } = createWorkerServices(testEnv);
    await previewFailures.record(removed.id);

    await artifacts.removeArtifact(removed.id);
    const fake = mockRenderer();
    fake.render.mockImplementation(async () => {
      await artifacts.removeArtifact(removedDuringRender.id);
      throw new Error('page closed');
    });
    await worker.queue({ messages: [message(removedDuringRender.id)] }, testEnv);

    await expect(env.MUNINN_BUCKET.head(`thumb-failures/${removed.id}`)).resolves.toBeNull();
    await expect(
      env.MUNINN_BUCKET.head(`thumb-failures/${removedDuringRender.id}`),
    ).resolves.toBeNull();
  });

  it('backfills existing images without queuing stored previews or PDFs', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const { artifacts, thumbnails } = createWorkerServices(testEnv);
    const pending = await publishImage(testEnv);
    const ready = await publishImage(testEnv);
    await thumbnails.write(ready.id, Uint8Array.of(1), currentLookVersion('image/png'));
    await artifacts.createArtifact({
      content: new TextEncoder().encode('%PDF-1.7'),
      description: 'PDF',
      filename: 'paper.pdf',
      mediaType: 'application/pdf',
      project: 'test',
      title: 'Paper',
    });
    expect(queue.send).toHaveBeenCalledTimes(2);

    await worker.scheduled(createScheduledController(), testEnv, createExecutionContext());

    expect(queue.sendBatch).toHaveBeenCalledExactlyOnceWith([{ body: pending.id }]);
  });

  it('backfills a missed send and a file whose wait has passed, but not one still waiting', async () => {
    const queue = queueBinding();
    queue.send.mockRejectedValue(new Error('queue offline'));
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const missed = await publishImage(testEnv);
    const due = await publishImage(testEnv);
    const waiting = await publishImage(testEnv);
    await putFailure(due.id, 2, new Date(Date.now() - 1000));
    await putFailure(waiting.id, 2, new Date(Date.now() + 60 * 60 * 1000));

    await worker.scheduled(createScheduledController(), testEnv, createExecutionContext());

    const sent = queue.sendBatch.mock.calls.flatMap(([batch]) => batch.map((m) => m.body));
    expect(sent.toSorted()).toEqual([missed.id, due.id].toSorted());
  });

  it('redraws a preview drawn with an older look and records the current one', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const current = await publishMarkdown(testEnv);
    const older = await publishMarkdown(testEnv);
    const { thumbnails } = createWorkerServices(testEnv);
    const look = currentLookVersion('text/markdown');
    await thumbnails.write(current, Uint8Array.of(1), look);
    // A preview stored before look versions existed carries no metadata.
    await env.MUNINN_BUCKET.put(`thumbs/${older}.jpg`, Uint8Array.of(2));

    const renders = await scanAndDrain(queue, testEnv, (fake) =>
      fake.render.mockResolvedValue(Uint8Array.of(3)),
    );

    expect(renders).toBe(1);
    await expect(thumbnails.read(older)).resolves.toEqual(Uint8Array.of(3));
    await expect(thumbnails.lookVersion(older)).resolves.toBe(look);
    await expect(thumbnails.read(current)).resolves.toEqual(Uint8Array.of(1));
  });

  it('keeps an outdated preview when its redraw fails, and waits before the next try', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const id = await publishMarkdown(testEnv);
    await env.MUNINN_BUCKET.put(`thumbs/${id}.jpg`, Uint8Array.of(2));
    let renders = 0;
    for (let scan = 0; scan < 2; scan += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each scan sees the previous one's record
      renders += await scanAndDrain(queue, testEnv, (fake) =>
        fake.render.mockRejectedValue(new Error('bad page')),
      );
    }

    expect(renders).toBe(1);
    const { previewFailures, thumbnails } = createWorkerServices(testEnv);
    await expect(thumbnails.read(id)).resolves.toEqual(Uint8Array.of(2));
    await expect(thumbnails.lookVersion(id)).resolves.toBe(UNRECORDED_LOOK_VERSION);
    await expect(previewFailures.isWaiting(id)).resolves.toBe(true);
  });

  it('does not open a page for a queued copy once the preview is current', async () => {
    const testEnv = workerEnv();
    const id = await publishMarkdown(testEnv);
    await createWorkerServices(testEnv).thumbnails.write(
      id,
      Uint8Array.of(1),
      currentLookVersion('text/markdown'),
    );
    const fake = mockRenderer();
    const copy = message(id);

    await worker.queue({ messages: [copy] }, testEnv);

    expect(fake.render).not.toHaveBeenCalled();
    expect(copy.ack).toHaveBeenCalledOnce();
  });

  it('still sweeps expired secrets if the backfill fails', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    await publishImage(testEnv);
    queue.sendBatch.mockRejectedValueOnce(new Error('transient outage'));
    const longAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await createSecretService({
      now: () => longAgo,
      store: new D1SecretStore(env.MUNINN_DB),
    }).create({ content: new TextEncoder().encode('stale'), label: 'Expired', ttlSeconds: 3600 });
    await expect(
      worker.scheduled(createScheduledController(), testEnv, createExecutionContext()),
    ).rejects.toThrow('transient outage');
    const rows = await env.MUNINN_DB.prepare('SELECT id FROM secrets').all();
    expect(rows.results).toEqual([]);
  });

  it('sends at most 100 ids at a time during catch-up', async () => {
    const queue = queueBinding();
    const testEnv = workerEnv({ MUNINN_THUMBNAILS: queue });
    const { artifacts } = createWorkerServices(testEnv);
    const created = await Promise.all(
      Array.from({ length: 101 }, async () =>
        artifacts.createArtifact({
          content: new TextEncoder().encode('text'),
          description: 'Note',
          mediaType: 'text/plain',
          project: 'test',
          title: 'Note',
        }),
      ),
    );
    await worker.scheduled(createScheduledController(), testEnv, createExecutionContext());
    const batches = queue.sendBatch.mock.calls.map(([batch]) => batch);
    expect(batches.map((batch) => batch.length)).toEqual([100, 1]);
    expect(
      batches
        .flat()
        .map((m) => m.body)
        .toSorted(),
    ).toEqual(created.map((a) => a.id).toSorted());
  });
});
