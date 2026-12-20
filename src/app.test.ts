import { once } from 'node:events';
import { mkdtemp, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import type { ServerType } from '@hono/node-server';
import { serve } from '@hono/node-server';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import MarkdownIt from 'markdown-it';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import { z } from 'zod';

import { createApp } from './app.js';
import { createArtifactService } from './artifacts/service.js';
import { ravenInkIssues } from './components/raven-ink.test-support.js';
import { FilesystemArtifactContentStore } from './data/filesystem-artifact-content-store.js';
import { FilesystemThumbnailStore } from './data/filesystem-thumbnail-store.js';
import { SqliteArtifactMetadataStore } from './data/sqlite-artifact-metadata-store.js';
import type { ArtifactService, ArtifactStore } from './data/store.js';
import { createArtifactStore, createByteNativeArtifactService } from './data/store.js';
import { markdownRenderer } from './markdown.js';
import type { MarkdownRenderer } from './markdown.js';

describe('app', () => {
  let dataDir: string;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-app-shell-'));
    const service = await createByteNativeArtifactService({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    app = createApp({ artifacts: service, mcp: service });
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  it('renders the homepage with the stylesheet linked', async () => {
    const res = await app.request('/');

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const body = await res.text();
    expect(body).toContain('Muninn');
    expect(body).toContain('/assets/app.css');
  });

  it('links the favicon set in the layout head', async () => {
    const res = await app.request('/');

    const body = await res.text();
    expect(body).toContain(
      '<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32"/>',
    );
    expect(body).toContain('<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"/>');
    expect(body).toContain('<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png"/>');
  });
});

describe('homepage and project list', () => {
  let dataDir: string;
  let store: ArtifactStore;
  let testApp: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-list-'));
    store = await createArtifactStore({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    testApp = createApp(store);
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  describe('get /', () => {
    it('shows a friendly empty state on a fresh install', async () => {
      const res = await testApp.request('/');

      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain('/assets/app.css');
      expect(body).toContain('No artifacts yet.');
      expect(body).toContain('Ask your agent to publish a file to Muninn. You’ll find it here.');
      // The raven illustration, drawn for the color scheme in use.
      expect(body).toContain('src="/assets/raven-empty.svg"');
      expect(body).toMatch(
        /<source[^>]*srcset="\/assets\/raven-empty-dark\.svg"[^>]*media="\(prefers-color-scheme: dark\)"/u,
      );
      expect(body).not.toContain('<a href="/view/');
    });

    it('lists all artifacts newest-first with links to the viewer and /p/:project', async () => {
      const first = await store.createArtifact({
        content: 'a',
        description: 'First one',
        project: 'artifacts',
        title: 'First',
        type: 'txt',
      });
      const second = await store.createArtifact({
        content: 'b',
        description: 'Second one',
        project: 'side project',
        title: 'Second',
        type: 'txt',
      });

      const res = await testApp.request('/');

      expect(res.status).toBe(200);
      const body = await res.text();

      // Newest first: second appears before first.
      expect(body.indexOf(second.title)).toBeLessThan(body.indexOf(first.title));

      expect(body).toContain(`href="/view/${first.id}"`);
      expect(body).toContain(`href="/view/${second.id}"`);
      expect(body).toContain('href="/p/artifacts"');
      // A project name with a space must be percent-encoded in the link.
      expect(body).toContain(`href="/p/${encodeURIComponent('side project')}"`);
      expect(body).toContain('href="/p/side%20project"');

      expect(body).toContain('First one');
      expect(body).toContain('Second one');
    });

    it('escapes HTML-ish title, project, and description text', async () => {
      await store.createArtifact({
        content: 'x',
        description: '<img src=x onerror=alert(1)>',
        project: '<b>bold project</b>',
        title: '<script>alert("xss")</script>',
        type: 'txt',
      });

      const res = await testApp.request('/');

      const body = await res.text();
      expect(body).not.toContain('<script>alert("xss")</script>');
      expect(body).not.toContain('<img src=x onerror=alert(1)>');
      expect(body).not.toContain('<b>bold project</b>');
      expect(body).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
      expect(body).toContain('&lt;img src=x onerror=alert(1)&gt;');
      expect(body).toContain('&lt;b&gt;bold project&lt;/b&gt;');
    });
  });

  describe('get /p/:project', () => {
    it('filters to the given project and decodes a url-encoded project name', async () => {
      const inProject = await store.createArtifact({
        content: 'a',
        description: 'In the target project',
        project: 'side project',
        title: 'In Project',
        type: 'txt',
      });
      const otherProject = await store.createArtifact({
        content: 'b',
        description: 'In a different project',
        project: 'other',
        title: 'Other Project',
        type: 'txt',
      });

      const res = await testApp.request(`/p/${encodeURIComponent('side project')}`);

      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain(`href="/view/${inProject.id}"`);
      expect(body).not.toContain(`href="/view/${otherProject.id}"`);
      expect(body).toContain('side project');
      expect(body).not.toContain('Other Project');
    });

    it('filters to a project name containing a slash', async () => {
      const nested = await store.createArtifact({
        content: 'a',
        description: 'Nested project',
        project: 'team/sub-project',
        title: 'Nested',
        type: 'txt',
      });

      const res = await testApp.request(`/p/${encodeURIComponent('team/sub-project')}`);

      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain(`href="/view/${nested.id}"`);
    });

    it('links back to all artifacts and shows the project name in the header', async () => {
      await store.createArtifact({
        content: 'a',
        description: 'd',
        project: 'artifacts',
        title: 'A',
        type: 'txt',
      });

      const res = await testApp.request('/p/artifacts');

      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain('href="/"');
      expect(body).toContain('artifacts');
    });

    it('shows the empty-state list UI (not a 404) for an unknown project', async () => {
      const res = await testApp.request('/p/does-not-exist');

      expect(res.status).toBe(200);
      const body = await res.text();
      expect(body).toContain('/assets/app.css');
      expect(body).toContain('No artifacts');
      expect(body).not.toContain('<a href="/a/');
    });
  });
});

describe('get /a/:id', () => {
  let dataDir: string;
  let store: ArtifactStore;
  let testApp: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-app-'));
    store = await createArtifactStore({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    testApp = createApp(store);
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  it('serves an html artifact verbatim, with no layout wrapper', async () => {
    const htmlContent = '<!doctype html><html><body><h1>Hi</h1></body></html>';
    const artifact = await store.createArtifact({
      content: htmlContent,
      description: 'A raw html doc',
      project: 'display-route',
      title: 'Raw HTML',
      type: 'html',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const body = await res.text();
    expect(body).toBe(htmlContent);
  });

  it('serves an html artifact in an opaque-origin sandbox that allows scripts, popups, and dialogs', async () => {
    const artifact = await store.createArtifact({
      content: '<!doctype html><script>document.title = "ran"</script>',
      description: 'Scripted html',
      project: 'display-route',
      title: 'Sandboxed HTML',
      type: 'html',
    });

    const get = await testApp.request(`/a/${artifact.id}`);
    const head = await testApp.request(`/a/${artifact.id}`, { method: 'HEAD' });

    // Popups escape the sandbox, so a target="_blank" link opens a normal
    // page. No allow-same-origin: the document gets an opaque origin, so its
    // scripts cannot read cookies, storage, or app responses. No allow-forms:
    // a form cannot submit to the app.
    const csp = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals';
    expect(get.headers.get('content-security-policy')).toBe(csp);
    expect(head.headers.get('content-security-policy')).toBe(csp);
  });

  it('renders an md artifact inside the layout, with content escaped', async () => {
    const artifact = await store.createArtifact({
      content: '# Heading\n\n<script>alert("xss")</script>\n\n```ts\nconst x = 1;\n```\n',
      description: 'Has a script tag',
      project: 'display-route',
      title: 'My Markdown',
      type: 'md',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    const body = await res.text();
    expect(body).toContain('/assets/app.css');
    // Metadata header stays escaped, same as any other artifact type.
    expect(body).toContain('My Markdown');
    expect(body).toContain('display-route');
    expect(body).toContain('Has a script tag');
    // Markdown body is rendered, not dumped in a <pre>, and its one heading
    // got a slugged anchor id (see markdown.test.ts for the full behavior).
    expect(body).toContain('<h1 id="heading-heading">Heading</h1>');
    // Code is highlighted in the browser, so the page links that script.
    expect(body).toContain('<code class="language-ts">');
    expect(body).toContain('<script src="/assets/highlight.js" type="module">');
    // The pipeline neutralizes inline HTML (markdown-it's html:false) — it
    // never reaches the response as a live tag, only as escaped text.
    expect(body).not.toContain('<script>alert("xss")</script>');
    expect(body).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    // A single heading isn't enough for a TOC, and there's no mermaid fence.
    expect(body).not.toContain('class="toc"');
    expect(body).not.toContain('/assets/mermaid.js');
  });

  it('renders a mermaid fence as a client-rendered diagram and links the mermaid script', async () => {
    const artifact = await store.createArtifact({
      content: '# Diagram\n\n```mermaid\nflowchart TD\n  A --> B\n```\n',
      description: 'Has a mermaid diagram',
      project: 'display-route',
      title: 'My Diagram',
      type: 'md',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    const body = await res.text();
    expect(body).toContain('<pre class="mermaid">flowchart TD');
    expect(body).toContain('<script src="/assets/mermaid.js" type="module">');
    expect(body).not.toContain('/assets/highlight.js');
  });

  it('does not link the mermaid script on an md page with no mermaid fence', async () => {
    const artifact = await store.createArtifact({
      content: '# No Diagram\n\nJust text and a ```ts\nconst x = 1;\n``` fence.\n',
      description: 'No mermaid here',
      project: 'display-route',
      title: 'No Diagram',
      type: 'md',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    const body = await res.text();
    expect(body).not.toContain('/assets/mermaid.js');
  });

  it('links no script at all on an md page with no fenced code', async () => {
    const artifact = await store.createArtifact({
      content: '# Prose\n\nJust text with `inline` code.\n',
      description: 'No scripts here',
      project: 'display-route',
      title: 'Prose Only',
      type: 'md',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    const body = await res.text();
    expect(body).not.toContain('<script');
  });

  it('renders the table of contents in a side column and folded below the header for 2+ headings', async () => {
    const artifact = await store.createArtifact({
      content: '# Title\n\n## Section One\n\ntext\n\n## Section Two\n\nmore text\n',
      description: 'Has multiple headings',
      project: 'display-route',
      title: 'Multi Heading',
      type: 'md',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    const body = await res.text();
    expect(body).toContain('href="#heading-section-one"');
    expect(body).toContain('href="#heading-section-two"');
    // One copy in the side column a wide screen shows, ahead of the article.
    const rail = /<aside class="reading-rail[^"]*">[\s\S]*?<\/aside>/u.exec(body)?.[0];
    expect(rail).toContain('class="toc"');
    // The other folds between the header and the text on a narrow screen.
    const descriptionIndex = body.indexOf('Has multiple headings');
    const foldIndex = body.indexOf('<details class="reading-fold');
    const contentIndex = body.indexOf('Section One</h2>');
    expect(descriptionIndex).toBeLessThan(foldIndex);
    expect(body.indexOf('class="toc"', foldIndex)).toBeLessThan(contentIndex);
  });

  it('omits the table of contents for an md page with fewer than 2 headings', async () => {
    const artifact = await store.createArtifact({
      content: '# Only Heading\n\nJust one heading and some text.\n',
      description: 'Single heading',
      project: 'display-route',
      title: 'Single Heading',
      type: 'md',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    const body = await res.text();
    expect(body).not.toContain('class="toc"');
  });

  it('reads an md artifact at its own link in Raven ink, with no viewer bar', async () => {
    const artifact = await store.createArtifact({
      content: '# Heading\n\nBody text.\n',
      description: 'A short note',
      project: 'display-route',
      title: 'Bare Note',
      type: 'md',
    });

    const body = await (await testApp.request(`/a/${artifact.id}`)).text();

    expect(body).toMatch(/<body class="[^"]*bg-raven-paper/u);
    expect(body).not.toContain('stone-50');
    expect(body).toContain('class="reading-prose');
    expect(body).toContain('href="/p/display-route"');
    // The bar belongs to the viewer; a signed reader or the preview renderer
    // may have no session, and the bar's links are the owner's.
    expect(body).not.toContain('data-viewer-close');
    expect(body).not.toContain('/assets/viewer.js');
    // With fewer than two headings there is no side column or fold.
    expect(body).not.toContain('reading-rail');
    expect(body).not.toContain('reading-fold');
  });

  it('renders a txt artifact inside the layout, with content escaped', async () => {
    const artifact = await store.createArtifact({
      content: 'plain text with a <tag> in it',
      description: 'Has an angle-bracket tag',
      project: 'display-route',
      title: 'My Text',
      type: 'txt',
    });

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('My Text');
    expect(body).toContain('plain text with a &lt;tag&gt; in it');
    expect(body).not.toContain('plain text with a <tag> in it');
    expect(body).toMatch(/<pre class="reading-text[^"]*">plain text/u);
    expect(body).not.toContain('data-viewer-close');
  });

  it('returns a styled 404 for an unknown id', async () => {
    const res = await testApp.request('/a/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toContain('text/html');
    const body = await res.text();
    expect(body).toContain('/assets/app.css');
    expect(body).toContain('not found');
    expect(body).toContain('does-not-exist');
  });

  // getArtifact deliberately rejects when a row's content file is missing
  // (see artifacts/service.ts) — a corrupt-store signal, not an ordinary "not
  // found". The route must let that propagate as a 500, not mask it as a 404.
  it('surfaces a corrupt store (row present, content file missing) as a 500', async () => {
    const artifact = await store.createArtifact({
      content: 'will be deleted out from under the row',
      description: 'Simulates a corrupt store',
      project: 'display-route',
      title: 'Corrupt',
      type: 'txt',
    });
    await unlink(join(dataDir, 'artifacts', `${artifact.id}.txt`));

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.status).toBe(500);
  });
});

describe('get /a/:id for a Markdown artifact', () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-rendering-'));
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  // The real renderer under a chosen version, counting every parse.
  async function openService(version: number) {
    let parses = 0;
    const renderer: MarkdownRenderer = {
      render: (markdown) => {
        parses += 1;
        return markdownRenderer.render(markdown);
      },
      version,
    };
    const service = createArtifactService(
      await SqliteArtifactMetadataStore.open(join(dataDir, 'artifacts.db')),
      new FilesystemArtifactContentStore(join(dataDir, 'artifacts')),
      renderer,
    );
    return { app: createApp({ artifacts: service, mcp: service }), parses: () => parses, service };
  }

  const notes = {
    content: new TextEncoder().encode('# Notes\n\n## One\n\n## Two\n\n```ts\nconst x = 1;\n```\n'),
    description: 'Rendered at create',
    mediaType: 'text/markdown' as const,
    project: 'renderings',
    title: 'Stored Notes',
  };

  it('serves the rendering stored at create without parsing Markdown', async () => {
    const opened = await openService(1);
    const artifact = await opened.service.createArtifact(notes);
    const parse = vi.spyOn(MarkdownIt.prototype, 'parse');

    const get = await opened.app.request(`/a/${artifact.id}`);
    const head = await opened.app.request(`/a/${artifact.id}`, { method: 'HEAD' });
    const parses = parse.mock.calls.length;
    parse.mockRestore();

    expect(get.status).toBe(200);
    expect(head.status).toBe(200);
    const body = await get.text();
    expect(body).toContain('Stored Notes');
    expect(body).toContain('<h2 id="heading-one">One</h2>');
    expect(body).toContain('class="toc"');
    expect(body).toContain('<script src="/assets/highlight.js" type="module">');
    expect(parses).toBe(0);
  });

  it('renders an outdated rendering again on its first view only', async () => {
    const artifact = await (await openService(1)).service.createArtifact(notes);
    const upgraded = await openService(2);

    const first = await upgraded.app.request(`/a/${artifact.id}`);
    const second = await upgraded.app.request(`/a/${artifact.id}`);

    await expect(first.text()).resolves.toContain('<h2 id="heading-one">One</h2>');
    await expect(second.text()).resolves.toContain('<h2 id="heading-one">One</h2>');
    expect(upgraded.parses()).toBe(1);
  });
});

describe('binary artifacts in browser routes', () => {
  let dataDir: string;
  let service: ArtifactService;
  let testApp: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-binary-app-'));
    service = await createByteNativeArtifactService({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    testApp = createApp({ artifacts: service, mcp: service });
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  function createBinary(
    content: Uint8Array,
    mediaType: 'application/pdf' | 'image/png' | 'image/svg+xml',
    filename: string,
  ) {
    return service.createArtifact({
      collection: 'ART-22',
      content,
      description: 'Browser binary fixture',
      filename,
      mediaType,
      project: 'browser-files',
      title: 'Binary Preview',
    });
  }

  it('lists binary artifacts with their minimal metadata and stable URL', async () => {
    const artifact = await createBinary(
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
      'image/png',
      'preview.png',
    );

    const res = await testApp.request('/');
    const body = await res.text();

    expect(res.status).toBe(200);
    // An image card opens the in-app viewer; the raw link stays at /a/:id.
    expect(body).toContain(`href="/view/${artifact.id}"`);
    expect(body).toContain('Binary Preview');
    expect(body).toContain('browser-files');
    expect(body).toContain('Browser binary fixture');
    expect(body).not.toContain('preview.png');
    // The gallery surfaces the collection and points each card at its thumbnail.
    expect(body).toContain('ART-22');
    expect(body).toContain(`src="/a/${artifact.id}/thumb"`);
  });

  it('serves allowlisted image bytes with inline, sniffing, and revalidation headers', async () => {
    const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const artifact = await createBinary(bytes, 'image/png', 'preview image.png');

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('content-disposition')).toBe(
      `inline; filename="preview image.png"; filename*=UTF-8''preview%20image.png`,
    );
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(res.headers.get('content-length')).toBe(String(bytes.byteLength));
    expect(res.headers.get('etag')).toMatch(/^"[A-Za-z0-9_-]+"$/u);
  });

  it.each([
    ['JPEG', Uint8Array.from([255, 216, 255, 219]), 'image/jpeg', 'photo.jpeg'],
    ['GIF', new TextEncoder().encode('GIF89a fixture'), 'image/gif', 'animation.gif'],
    [
      'WebP',
      Uint8Array.from([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80]),
      'image/webp',
      'preview.webp',
    ],
  ] as const)(
    'serves allowlisted %s bytes with canonical response headers',
    async (_name, bytes, mediaType, filename) => {
      const artifact = await service.createArtifact({
        content: bytes,
        description: 'Browser binary fixture',
        filename,
        mediaType,
        project: 'browser-files',
        title: 'Binary Preview',
      });

      const res = await testApp.request(`/a/${artifact.id}`);

      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
      expect(res.headers.get('content-type')).toBe(mediaType);
      expect(res.headers.get('content-disposition')).toContain(`filename="${filename}"`);
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('cache-control')).toBe('no-cache');
    },
  );

  it('uses an ASCII fallback and RFC 5987 encoding for non-ASCII filenames', async () => {
    const artifact = await createBinary(
      Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
      'image/png',
      "雪!draft(1)*'.png",
    );

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe(
      `inline; filename="_!draft(1)*'.png"; filename*=UTF-8''%E9%9B%AA!draft%281%29%2A%27.png`,
    );
  });

  it('returns 304 without a body when If-None-Match contains the current ETag', async () => {
    const artifact = await createBinary(
      new TextEncoder().encode('%PDF-1.7\nfixture'),
      'application/pdf',
      'report.pdf',
    );
    const first = await testApp.request(`/a/${artifact.id}`);
    const etag = first.headers.get('etag')!;

    const res = await testApp.request(`/a/${artifact.id}`, {
      headers: { 'If-None-Match': `"other", ${etag}` },
    });

    expect(res.status).toBe(304);
    await expect(res.text()).resolves.toBe('');
    expect(res.headers.get('etag')).toBe(etag);
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });

  it('answers HEAD with GET-equivalent headers and no body', async () => {
    const bytes = new TextEncoder().encode('%PDF-1.7\nfixture');
    const artifact = await createBinary(bytes, 'application/pdf', 'report.pdf');

    const get = await testApp.request(`/a/${artifact.id}`);
    const head = await testApp.request(`/a/${artifact.id}`, { method: 'HEAD' });

    expect(head.status).toBe(200);
    await expect(head.text()).resolves.toBe('');
    expect(head.headers.get('content-type')).toBe(get.headers.get('content-type'));
    expect(head.headers.get('content-disposition')).toBe(get.headers.get('content-disposition'));
    expect(head.headers.get('etag')).toBe(get.headers.get('etag'));
    expect(head.headers.get('content-length')).toBe(get.headers.get('content-length'));
  });

  it('applies a restrictive CSP to SVG responses', async () => {
    const artifact = await createBinary(
      new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      'image/svg+xml',
      'diagram.svg',
    );

    const res = await testApp.request(`/a/${artifact.id}`);

    expect(res.headers.get('content-security-policy')).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    );
  });
});

// The frame element the viewer renders for a page kind.
function frameOf(body: string): string {
  const frame = /<iframe[^>]*>/u.exec(body)?.[0];
  expect(frame).toBeDefined();
  return frame!;
}

describe('the viewer', () => {
  let dataDir: string;
  let service: ArtifactService;
  let testApp: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-viewer-'));
    service = await createByteNativeArtifactService({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    testApp = createApp({ artifacts: service, mcp: service });
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

  function createPng(title = 'Water tower sketch') {
    return service.createArtifact({
      content: PNG,
      description: 'North elevation',
      filename: 'tower.png',
      mediaType: 'image/png',
      project: 'oakdale signage',
      title,
    });
  }

  function createText() {
    return service.createArtifact({
      content: new TextEncoder().encode('plain notes'),
      description: 'Notes',
      mediaType: 'text/plain',
      project: 'oakdale signage',
      title: 'Notes',
    });
  }

  it('frames an image in a page with breadcrumbs back to the boards', async () => {
    const artifact = await createPng();

    const res = await testApp.request(`/view/${artifact.id}`);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(body).toContain('<title>Water tower sketch · Muninn</title>');
    expect(body).toContain('href="/"');
    expect(body).toContain('href="/p/oakdale%20signage"');
    expect(body).toContain('aria-current="page"');
    expect(body).toContain(`src="/a/${artifact.id}"`);
    expect(body).toContain('/assets/viewer.js');
  });

  it('offers the original, a download, and a close that leads to the project board', async () => {
    const artifact = await createPng();

    const body = await (await testApp.request(`/view/${artifact.id}`)).text();

    expect(body).toContain(`href="/a/${artifact.id}"`);
    expect(body).toContain(`href="/a/${artifact.id}/download"`);
    expect(body).toMatch(/<a[^>]*href="\/p\/oakdale%20signage"[^>]*data-viewer-close/u);
  });

  it('escapes the title it shows', async () => {
    const artifact = await createPng('<b>bold</b> & "quoted"');

    const body = await (await testApp.request(`/view/${artifact.id}`)).text();

    expect(body).not.toContain('<b>bold</b>');
    expect(body).toContain('&lt;b&gt;bold&lt;/b&gt; &amp;');
  });

  function createPdf() {
    return service.createArtifact({
      content: new TextEncoder().encode('%PDF-1.7\nfixture'),
      description: 'Quarterly numbers',
      filename: 'report.pdf',
      mediaType: 'application/pdf',
      project: 'oakdale signage',
      title: 'Storage report',
    });
  }

  function createHtml() {
    return service.createArtifact({
      content: new TextEncoder().encode('<!doctype html><h1>Dashboard</h1>'),
      description: 'Release status',
      mediaType: 'text/html',
      project: 'oakdale signage',
      title: 'Release dashboard',
    });
  }

  it('frames a PDF from its own link, unsandboxed so the browser can show it', async () => {
    const artifact = await createPdf();

    const res = await testApp.request(`/view/${artifact.id}`);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain('<title>Storage report · Muninn</title>');
    const frame = frameOf(body);
    expect(frame).toContain(`src="/a/${artifact.id}"`);
    expect(frame).toContain('title="Storage report"');
    expect(frame).not.toContain('sandbox');
    expect(body).toContain(`href="/a/${artifact.id}/download"`);
    expect(body).toMatch(/<a[^>]*href="\/p\/oakdale%20signage"[^>]*data-viewer-close/u);
  });

  it('frames an HTML artifact inside the same sandbox its response sets', async () => {
    const artifact = await createHtml();

    const body = await (await testApp.request(`/view/${artifact.id}`)).text();

    const frame = frameOf(body);
    expect(frame).toContain(`src="/a/${artifact.id}?viewer"`);
    expect(frame).toContain(
      'sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals"',
    );
  });

  it('keeps the sandbox CSP on the HTML response the viewer frames', async () => {
    const artifact = await createHtml();

    const res = await testApp.request(`/a/${artifact.id}?viewer`);

    expect(res.headers.get('content-security-policy')).toBe(
      'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals',
    );
  });

  // A link followed inside the frame would leave the bar naming the wrong
  // draft, lose the owner's session, and trap Close in the frame's history.
  it('turns off links in the HTML it serves to the viewer, after the doctype', async () => {
    const artifact = await createHtml();

    const framed = await (await testApp.request(`/a/${artifact.id}?viewer`)).text();
    const raw = await (await testApp.request(`/a/${artifact.id}`)).text();

    expect(framed).toMatch(/^<!doctype html><script>[^<]*preventDefault[^<]*<\/script><h1>/u);
    expect(raw).toBe('<!doctype html><h1>Dashboard</h1>');
  });

  it('keeps the doctype first when comments come before it', async () => {
    const artifact = await service.createArtifact({
      content: new TextEncoder().encode('<!-- built by an agent -->\n<!DOCTYPE html><p>page</p>'),
      description: 'Commented',
      mediaType: 'text/html',
      project: 'oakdale signage',
      title: 'Commented',
    });

    const framed = await (await testApp.request(`/a/${artifact.id}?viewer`)).text();

    expect(framed).toMatch(
      /^<!-- built by an agent -->\n<!DOCTYPE html><script>[^<]*auxclick[^<]*<\/script><p>page/u,
    );
  });

  it('turns off links in HTML that has no doctype', async () => {
    const artifact = await service.createArtifact({
      content: new TextEncoder().encode('<p><a href="/">home</a></p>'),
      description: 'Fragment',
      mediaType: 'text/html',
      project: 'oakdale signage',
      title: 'Fragment',
    });

    const framed = await (await testApp.request(`/a/${artifact.id}?viewer`)).text();

    expect(framed).toMatch(/^<script>[^<]*preventDefault[^<]*<\/script><p><a href="\/">/u);
  });

  it('offers no actual size and no dimensions for a page', async () => {
    const artifacts = [await createPdf(), await createHtml()];
    const bodies = await Promise.all(
      artifacts.map(async (artifact) => (await testApp.request(`/view/${artifact.id}`)).text()),
    );

    for (const body of bodies) {
      expect(body).not.toContain('data-viewer-zoom');
      expect(body).not.toContain('data-viewer-size');
      expect(body).not.toContain('data-viewer-image');
    }
  });

  it('shows an image, not a frame, for an image', async () => {
    const artifact = await createPng();

    const body = await (await testApp.request(`/view/${artifact.id}`)).text();

    expect(body).not.toContain('<iframe');
    expect(body).toContain('data-viewer-zoom');
  });

  it('links PDF and HTML cards to the viewer', async () => {
    const pdf = await createPdf();
    const html = await createHtml();

    const body = await (await testApp.request('/')).text();

    expect(body).toContain(`href="/view/${pdf.id}"`);
    expect(body).toContain(`href="/view/${html.id}"`);
  });

  function createMarkdown(content: string) {
    return service.createArtifact({
      content: new TextEncoder().encode(content),
      description: 'Retry rules',
      mediaType: 'text/markdown',
      project: 'oakdale signage',
      title: 'Queue notes',
    });
  }

  it('reads a Markdown artifact on the page, below the bar', async () => {
    const artifact = await createMarkdown(
      '## Why\n\nBecause.\n\n## How\n\n```ts\nconst x = 1;\n```\n\n```mermaid\nflowchart TD\n  A --> B\n```\n',
    );

    const res = await testApp.request(`/view/${artifact.id}`);
    const body = await res.text();

    expect(res.status).toBe(200);
    expect(body).toContain('<title>Queue notes · Muninn</title>');
    // The bar: crumbs back to the boards, the draft's own link, download, close.
    expect(body).toContain('href="/p/oakdale%20signage"');
    expect(body).toContain(`href="/a/${artifact.id}"`);
    expect(body).toContain(`href="/a/${artifact.id}/download"`);
    expect(body).toContain('data-viewer-close');
    expect(body).toContain('<span class="font-mono text-xs">md</span>');
    // The document itself, not a frame of it, with its contents and scripts.
    expect(body).not.toContain('<iframe');
    expect(body).not.toContain('data-viewer-zoom');
    expect(body).toContain('Retry rules');
    expect(body).toContain('<h2 id="heading-why">Why</h2>');
    expect(body).toContain('reading-rail');
    expect(body).toContain('<script src="/assets/highlight.js" type="module">');
    expect(body).toContain('<script src="/assets/mermaid.js" type="module">');
    expect(body).toContain('<script src="/assets/viewer.js" type="module">');
  });

  // The viewer page sits at /view/:id, so a URL relative to the document must
  // be written out the way /a/:id resolves it.
  it('points a Markdown artifact’s relative image and link at /a/, as its own link does', async () => {
    const artifact = await createMarkdown(
      '![chart](xdcXRraEER) and [the guide](qz6JcTA3sv#part)\n',
    );

    const pages = await Promise.all(
      [`/view/${artifact.id}`, `/a/${artifact.id}`].map(async (path) =>
        (await testApp.request(path)).text(),
      ),
    );

    for (const body of pages) {
      expect(body).toContain('<img src="/a/xdcXRraEER" alt="chart">');
      expect(body).toContain('<a href="/a/qz6JcTA3sv#part">the guide</a>');
    }
  });

  it('reads a text artifact on the page, escaped, below the bar', async () => {
    const artifact = await service.createArtifact({
      content: new TextEncoder().encode('a <tag> in notes'),
      description: 'Notes',
      mediaType: 'text/plain',
      project: 'oakdale signage',
      title: 'Notes',
    });

    const body = await (await testApp.request(`/view/${artifact.id}`)).text();

    expect(body).toContain('data-viewer-close');
    expect(body).toMatch(/<pre class="reading-text[^"]*">a &lt;tag&gt; in notes<\/pre>/u);
    expect(body).not.toContain('<iframe');
    expect(body).not.toContain('/assets/highlight.js');
  });

  it('shows the not-found page in Raven ink, with the mark as plain text', async () => {
    const bodies = await Promise.all(
      ['/a/does-not-exist', '/view/does-not-exist'].map(async (path) =>
        (await testApp.request(path)).text(),
      ),
    );

    for (const body of bodies) {
      expect(ravenInkIssues(body)).toEqual([]);
      expect(body).toContain('Check the link or ask the sender for a new one.');
      expect(body).toContain('>does-not-exist</code>');
      expect(body).toContain('src="/assets/raven-missing.svg" alt=""');
      // A reader of /a/:id may have no session, so the mark links nowhere.
      expect(body).toMatch(
        /<p[^>]*>(?:(?!<\/p>)[\s\S])*src="\/assets\/app-icon\.svg"(?:(?!<\/p>)[\s\S])*>Muninn<\/span>/u,
      );
      expect(body).not.toContain('<a href="/"');
    }
  });

  it('returns the styled 404 for an unknown id', async () => {
    const res = await testApp.request('/view/nope');

    expect(res.status).toBe(404);
    await expect(res.text()).resolves.toContain('Artifact not found');
  });

  it('links Markdown and text cards to the viewer', async () => {
    const text = await createText();
    const notes = await createMarkdown('# Notes\n');

    const body = await (await testApp.request('/')).text();

    expect(body).toContain(`href="/view/${text.id}"`);
    expect(body).toContain(`href="/view/${notes.id}"`);
  });

  describe('get /a/:id/download', () => {
    it('returns the same bytes as an attachment', async () => {
      const artifact = await createPng();

      const res = await testApp.request(`/a/${artifact.id}/download`);

      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
      expect(res.headers.get('content-type')).toBe('image/png');
      expect(res.headers.get('content-disposition')).toBe(
        `attachment; filename="tower.png"; filename*=UTF-8''tower.png`,
      );
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    });

    it('names a download that has no filename after its id and kind', async () => {
      const artifact = await createText();

      const res = await testApp.request(`/a/${artifact.id}/download`);

      expect(res.status).toBe(200);
      await expect(res.text()).resolves.toBe('plain notes');
      expect(res.headers.get('content-disposition')).toBe(
        `attachment; filename="${artifact.id}.txt"; filename*=UTF-8''${artifact.id}.txt`,
      );
    });

    it('leaves the raw link inline', async () => {
      const artifact = await createPng();

      const res = await testApp.request(`/a/${artifact.id}`);

      expect(res.headers.get('content-disposition')).toMatch(/^inline;/u);
    });

    it('returns 404 for an unknown id', async () => {
      const res = await testApp.request('/a/nope/download');

      expect(res.status).toBe(404);
    });
  });
});

describe('gallery index', () => {
  let dataDir: string;
  let service: ArtifactService;
  let thumbnails: FilesystemThumbnailStore;
  let testApp: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-gallery-'));
    service = await createByteNativeArtifactService({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    testApp = createApp({ artifacts: service, mcp: service });
    await service.createArtifact({
      content: new TextEncoder().encode('<h1>a</h1>'),
      description: 'An html one',
      mediaType: 'text/html',
      project: 'scanner',
      title: 'Html in scanner',
    });
    await service.createArtifact({
      content: new TextEncoder().encode('# b'),
      description: 'A markdown one',
      mediaType: 'text/markdown',
      project: 'scanner',
      title: 'Markdown in scanner',
    });
    await service.createArtifact({
      content: new TextEncoder().encode('c'),
      description: 'A text one',
      mediaType: 'text/plain',
      project: 'side project',
      title: 'Text in side project',
    });
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  it('renders project and kind filter links with counts', async () => {
    const body = await (await testApp.request('/')).text();

    expect(body).toContain('href="/p/scanner"');
    expect(body).toContain('href="/p/side%20project"');
    expect(body).toContain('href="/?kind=html"');
    expect(body).toContain('href="/?kind=md"');
    expect(body).toContain('href="/?kind=txt"');
    // Counts sit next to their labels: scanner has 2, html has 1.
    expect(body).toMatch(/scanner<[^>]*>\s*<[^>]*>2</u);
    expect(body).toMatch(/html<[^>]*>\s*<[^>]*>1</u);
  });

  it('filters the home gallery by kind and keeps the project links', async () => {
    const body = await (await testApp.request('/?kind=md')).text();

    expect(body).toContain('Markdown in scanner');
    expect(body).not.toContain('Html in scanner');
    expect(body).not.toContain('Text in side project');
    expect(body).toContain('href="/p/side%20project"');
  });

  it('filters a project page by kind with project-scoped kind links', async () => {
    const body = await (await testApp.request('/p/scanner?kind=html')).text();

    expect(body).toContain('Html in scanner');
    expect(body).not.toContain('Markdown in scanner');
    expect(body).toContain('href="/p/scanner?kind=md"');
    expect(body).not.toContain('kind=txt');
  });

  it('carries the navigation in one header: selector, kind links, and count', async () => {
    const body = await (await testApp.request('/')).text();
    const header = /<header[^>]*>([\s\S]*?)<\/header>/u.exec(body)?.[1];

    expect(header).toBeDefined();
    // The selector is a details element listing every project with counts,
    // and "All projects" carries the sum.
    expect(header).toMatch(/<details[^>]*>[\s\S]*<summary[^>]*>(?:<span[^>]*>)?All projects</u);
    expect(header).toMatch(/All projects<[^>]*>\s*<[^>]*>3</u);
    expect(header).toContain('href="/p/side%20project"');
    // The kind links and the count live in the header, not a second row.
    expect(header).toContain('href="/?kind=md"');
    expect(header).toContain('3 artifacts');
    expect(body.match(/<nav\b/gu)).toHaveLength(1);
  });

  it('scopes the count to the project and names it in the selector on a project page', async () => {
    const body = await (await testApp.request('/p/scanner')).text();
    const header = /<header[^>]*>([\s\S]*?)<\/header>/u.exec(body)?.[1];

    expect(header).toMatch(/<summary[^>]*>(?:<span[^>]*>)?scanner</u);
    expect(header).toContain('2 artifacts');
    expect(header).toMatch(/All projects<[^>]*>\s*<[^>]*>3</u);
    expect(header).toContain('href="/p/side%20project"');
    expect(header).toMatch(/side project<[^>]*>\s*<[^>]*>1</u);

    const single = await (await testApp.request('/p/side%20project')).text();
    expect(single).toContain('1 artifact<');
  });

  it('tells a filtered-out project apart from an empty one', async () => {
    const filtered = await (await testApp.request('/p/scanner?kind=png')).text();
    expect(filtered).toContain('No png artifacts in scanner.');
    expect(filtered).not.toContain('No artifacts in scanner yet.');

    const empty = await (await testApp.request('/p/nothing-here?kind=png')).text();
    expect(empty).toContain('No artifacts in nothing-here yet.');

    const home = await (await testApp.request('/?kind=png')).text();
    expect(home).toContain('No png artifacts yet.');

    // The illustrated first-run prompt is only for a gallery with nothing in it.
    for (const miss of [filtered, empty, home]) {
      expect(miss).not.toContain('raven-empty');
      expect(miss).not.toContain('Ask your agent to publish');
    }
  });

  it('marks only the active kind filter as the current page', async () => {
    const filtered = await (await testApp.request('/?kind=md')).text();
    expect(filtered).toMatch(/<a href="\/\?kind=md"[^>]*aria-current="page"/u);
    expect(filtered.match(/aria-current=/gu)).toHaveLength(1);

    const all = await (await testApp.request('/p/scanner')).text();
    expect(all).toMatch(/<a href="\/p\/scanner"[^>]*aria-current="page"[^>]*>All kinds</u);
    expect(all.match(/aria-current=/gu)).toHaveLength(1);
  });

  it.each([
    ['/', 'png'],
    ['/p/scanner', 'txt'], // The text file belongs to a different project.
  ])('keeps an empty kind filter selected on %s', async (basePath, kind) => {
    const url = `${basePath}?kind=${kind}`;
    const body = await (await testApp.request(url)).text();

    const current = /<a href="([^"]+)"[^>]*aria-current="page"[^>]*>(.*?)<\/a>/u.exec(body);
    expect(current?.[1]).toBe(url);
    expect(current?.[2]).toContain(`>${kind}</span>`);
    expect(current?.[2]).toContain('>0</span>');
    expect(body.match(/aria-current=/gu)).toHaveLength(1);
    expect(body).not.toContain('href="/a/');
  });

  it('links the Muninn mark home from the header, replacing the old text wordmark', async () => {
    const body = await (await testApp.request('/p/scanner')).text();
    const header = /<header[^>]*>([\s\S]*?)<\/header>/u.exec(body)?.[1] ?? '';

    expect(header).toMatch(
      /<a href="\/"[^>]*>(?:(?!<\/a>)[\s\S])*src="\/assets\/app-icon\.svg"(?:(?!<\/a>)[\s\S])*>Muninn<\/span>/u,
    );
    expect(body).not.toContain('a<span');
  });

  it('shows every artifact for an unknown kind', async () => {
    const body = await (await testApp.request('/?kind=exe')).text();

    expect(body).toContain('Html in scanner');
    expect(body).toContain('Text in side project');
  });

  it('serves a kind-specific SVG placeholder at /a/:id/thumb', async () => {
    const artifact = (await service.listArtifacts({ project: 'side project' }))[0]!;

    const res = await testApp.request(`/a/${artifact.id}/thumb`);

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('image/svg+xml');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    const body = await res.text();
    expect(body).toContain('<svg');
    expect(body).toContain('txt');
  });

  it('returns 404 from /a/:id/thumb for an unknown artifact', async () => {
    const res = await testApp.request('/a/nope/thumb');

    expect(res.status).toBe(404);
  });

  describe('with a thumbnail store', () => {
    const jpeg = Uint8Array.from([255, 216, 255, 224, 0, 16]);

    beforeEach(() => {
      thumbnails = new FilesystemThumbnailStore(join(dataDir, 'thumbs'));
      testApp = createApp({ artifacts: service, mcp: service, thumbnails });
    });

    it('serves the stored JPEG with an ETag, and 304 when it matches', async () => {
      const artifact = (await service.listArtifacts({ project: 'scanner' }))[0]!;
      await thumbnails.write(artifact.id, jpeg, 1);

      const res = await testApp.request(`/a/${artifact.id}/thumb`);

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/jpeg');
      expect(res.headers.get('cache-control')).toBe('no-cache');
      const etag = res.headers.get('etag');
      expect(etag).toMatch(/^"[A-Za-z0-9_-]+"$/u);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(jpeg);

      const revalidated = await testApp.request(`/a/${artifact.id}/thumb`, {
        headers: { 'If-None-Match': etag! },
      });
      expect(revalidated.status).toBe(304);
    });

    it('falls back to the placeholder for an artifact without a stored preview', async () => {
      const artifact = (await service.listArtifacts({ project: 'scanner' }))[0]!;

      const res = await testApp.request(`/a/${artifact.id}/thumb`);

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('image/svg+xml');
    });
  });
});

describe('mcp add_artifact -> display round-trip', () => {
  let dataDir: string;
  let store: ArtifactStore;
  let server: ServerType;
  let client: Client;
  let baseOrigin: string;
  const originalPublicBaseUrl = process.env.MUNINN_PUBLIC_BASE_URL;

  beforeAll(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-round-trip-'));
    store = await createArtifactStore({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    const roundTripApp = createApp(store);

    server = serve({ fetch: roundTripApp.fetch, port: 0 });
    await once(server, 'listening');
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('expected serve() to bind a network address');
    }
    baseOrigin = `http://localhost:${String(address.port)}`;
    process.env.MUNINN_PUBLIC_BASE_URL = baseOrigin;

    client = new Client({ name: 'artifacts-round-trip-client', version: '0.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${baseOrigin}/mcp`)));
  });

  afterAll(async () => {
    await client.close();
    await promisify(server.close.bind(server))();
    await rm(dataDir, { force: true, recursive: true });
    if (originalPublicBaseUrl === undefined) {
      delete process.env.MUNINN_PUBLIC_BASE_URL;
    } else {
      process.env.MUNINN_PUBLIC_BASE_URL = originalPublicBaseUrl;
    }
  });

  it('fetches the URL returned by add_artifact and gets the stored content', async () => {
    const raw = await client.callTool({
      arguments: {
        content: 'Round-trip body',
        description: 'Created via MCP, fetched via the display route',
        project: 'round-trip',
        title: 'Round Trip Artifact',
        type: 'txt',
      },
      name: 'add_artifact',
    });
    const result = CallToolResultSchema.parse(raw);
    const [first] = result.content;
    if (!first || first.type !== 'text') {
      throw new Error('expected a text content block');
    }
    const added = z.object({ id: z.string(), url: z.string() }).parse(JSON.parse(first.text));
    expect(added.url).toBe(`${baseOrigin}/a/${added.id}`);

    const res = await fetch(added.url);

    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('Round Trip Artifact');
    expect(body).toContain('Round-trip body');
  });
});

// The request a sandboxed artifact script can send without a CORS
// preflight: a no-cors POST with a CORS-safelisted content type.
function removeRequest(id: string, headers: Record<string, string> = {}): RequestInit {
  return {
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { arguments: { id }, name: 'remove_artifact' },
    }),
    headers: { 'Content-Type': 'text/plain; x=application/json', ...headers },
    method: 'POST',
  };
}

describe('post /mcp from a web page', () => {
  let dataDir: string;
  let store: ArtifactStore;
  let testApp: ReturnType<typeof createApp>;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'artifacts-mcp-origin-'));
    store = await createArtifactStore({
      databasePath: join(dataDir, 'artifacts.db'),
      filesDir: join(dataDir, 'artifacts'),
    });
    testApp = createApp(store);
  });

  afterEach(async () => {
    await rm(dataDir, { force: true, recursive: true });
  });

  async function createVictim() {
    return store.createArtifact({
      content: 'victim',
      description: 'Target of a write from an artifact',
      project: 'mcp-origin',
      title: 'Victim',
      type: 'txt',
    });
  }

  it('rejects a request whose Origin is null, so the artifact is not removed', async () => {
    const victim = await createVictim();

    const res = await testApp.request('/mcp', removeRequest(victim.id, { Origin: 'null' }));

    expect(res.status).toBe(403);
    await expect(store.getArtifact(victim.id)).resolves.not.toBeNull();
  });

  // Any web page can send the same no-cors POST, with its own Origin.
  it('rejects the request from another origin, so the artifact is not removed', async () => {
    const victim = await createVictim();

    const res = await testApp.request(
      '/mcp',
      removeRequest(victim.id, { Origin: 'https://evil.example' }),
    );

    expect(res.status).toBe(403);
    await expect(store.getArtifact(victim.id)).resolves.not.toBeNull();
  });

  // The default base URL names wherever a local dev server may run, not this
  // instance, so only a configured base URL is trusted.
  it('rejects the default base URL origin when none is configured', async () => {
    const victim = await createVictim();
    const configured = process.env.MUNINN_PUBLIC_BASE_URL;
    const configuredPort = process.env.MUNINN_PORT;
    delete process.env.MUNINN_PUBLIC_BASE_URL;
    delete process.env.MUNINN_PORT;

    try {
      const res = await testApp.request(
        '/mcp',
        removeRequest(victim.id, { Origin: 'http://localhost:4243' }),
      );

      expect(res.status).toBe(403);
    } finally {
      if (configured !== undefined) {
        process.env.MUNINN_PUBLIC_BASE_URL = configured;
      }
      if (configuredPort !== undefined) {
        process.env.MUNINN_PORT = configuredPort;
      }
    }
    await expect(store.getArtifact(victim.id)).resolves.not.toBeNull();
  });

  it('serves the request from this server’s own origin', async () => {
    const victim = await createVictim();

    // app.request() resolves paths against http://localhost.
    const res = await testApp.request(
      '/mcp',
      removeRequest(victim.id, { Origin: 'http://localhost' }),
    );

    expect(res.status).toBe(200);
    await expect(store.getArtifact(victim.id)).resolves.toBeNull();
  });

  it('still serves the same request from a client that sends no Origin', async () => {
    const victim = await createVictim();

    const res = await testApp.request('/mcp', removeRequest(victim.id));

    expect(res.status).toBe(200);
    await expect(store.getArtifact(victim.id)).resolves.toBeNull();
  });
});
