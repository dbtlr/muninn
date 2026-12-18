import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig, toolingPlugin } from '@dbtlr/tooling';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';

import { MIGRATIONS_DIR } from './src/migrations-dir.js';
import { THUMBNAIL_MERMAID_BUNDLE } from './src/thumbnails/mermaid-bundle.js';
import { FORBIDDEN_MODULES } from './src/worker-forbidden-modules.js';

// Copies Mermaid's single-file bundle into the build for the thumbnail
// renderer (src/thumbnails/mermaid-renderer.ts), which draws diagrams in a
// browser with no network. The client entry above cannot serve there: it
// loads each diagram type as a chunk over the network. Mermaid stays a dev
// dependency; the runtime image gets this one file.
function thumbnailMermaidBundle(): Plugin {
  return {
    apply: 'build',
    async generateBundle() {
      const source = createRequire(import.meta.url).resolve('mermaid/dist/mermaid.min.js');
      this.emitFile({
        fileName: THUMBNAIL_MERMAID_BUNDLE,
        source: await readFile(source),
        type: 'asset',
      });
    },
    name: 'muninn:thumbnail-mermaid-bundle',
  };
}

// Composition path: toolingPlugin batteries (node: true, pack) — `dev` runs the
// server straight off src/ via tsx watch, but `build` needs a real production
// artifact: a prod-only `npm/pnpm install` skips devDependencies (tsx included),
// so shipping TS source for tsx to run at start time breaks a slim Docker image.
// `pack` (tsdown under the hood) bundles src/server.ts and its local imports —
// including the hono/jsx components — into dist/server.js, keeping `hono` and
// `@hono/node-server` external (they're real "dependencies", present after a
// prod install). `fixedExtension: false` picks the plain `.js` extension (this
// package.json is `"type": "module"`) so `node dist/server.js` just works.
// Vite itself builds the static assets: the Tailwind stylesheet and the
// client-side scripts, src/client/highlight.ts (shiki),
// src/client/mermaid.ts, and src/client/secret.ts (the one-time secret page).
// The first two are large dependencies, so they must stay Vite-built static
// assets, never something `pack` pulls into the server bundle:
// dist/server.js never imports src/client/.
export default defineConfig({
  // Static assets are served under /assets (see serveStatic in static-files.ts, which
  // strips that prefix and reads from dist/public). Vite's own default base
  // ("/") assumes the build output is served from the site root, so without
  // this, the scripts' code-split chunk imports (mermaid lazily imports a
  // module per diagram type, and highlight.js one per grammar) resolve to
  // bare root-relative paths like /chunks/<name>-<hash>.js instead of
  // /assets/chunks/<name>-<hash>.js — a 404 in the browser even though the
  // file exists right there in dist/public.
  base: '/assets/',
  build: {
    // Mermaid's own largest lazily-loaded diagram-renderer chunk is ~663 kB
    // — expected and fine (it's an extra chunk file, only fetched for the
    // diagram type actually used, never the server bundle); raised past that
    // so the build doesn't print a size warning for a chunk that's supposed
    // to be that size.
    chunkSizeWarningLimit: 700,
    emptyOutDir: true,
    outDir: 'dist/public',
    rollupOptions: {
      input: {
        highlight: 'src/client/highlight.ts',
        mermaid: 'src/client/mermaid.ts',
        secret: 'src/client/secret.ts',
        styles: 'src/client/styles.css',
        viewer: 'src/client/viewer.ts',
      },
      output: {
        // Fixed filenames (no content hash) so the server layout/artifact
        // page can link stable /assets/app.css, /assets/highlight.js, and
        // /assets/mermaid.js paths without reading a Vite manifest. The
        // lazily imported chunks behind them (diagram types, grammars,
        // themes) still get hashed names via chunkFileNames below, so they
        // cache-bust normally; only the entry points the server links to
        // need fixed names.
        assetFileNames: 'app.css',
        chunkFileNames: 'chunks/[name]-[hash].js',
        entryFileNames: '[name].js',
      },
    },
  },
  plugins: [
    toolingPlugin({
      lint: {
        overrides: [
          // The data store is single-user KISS: synchronous fs calls paired
          // with node:sqlite's synchronous DatabaseSync, not async I/O we
          // forgot to await.
          { files: ['src/data/**/*.ts'], rules: { 'node/no-sync': 'off' } },
          // The thumbnail render rules both runtimes share, and the Worker's
          // Browser Rendering renderer. The Worker bundle must be able to
          // reach them. Rather than track which Node built-ins
          // workerd provides, they take only types from Node, Playwright,
          // and the Node-only renderer modules, and must spell built-ins
          // with the node: prefix so the pattern sees them.
          {
            files: [
              'src/thumbnails/browser-rendering-renderer.ts',
              'src/thumbnails/capture.ts',
              'src/thumbnails/settle.ts',
              'src/thumbnails/types.ts',
            ],
            rules: {
              'no-restricted-imports': [
                'error',
                {
                  patterns: [
                    {
                      allowTypeImports: true,
                      group: [
                        // Every Node built-in, then the modules the Worker
                        // bundle check forbids, each with its subpaths.
                        'node:*',
                        'node:*/**',
                        ...FORBIDDEN_MODULES.flatMap((name) => [name, `${name}/**`]),
                        // Any extension: the tsconfig allows importing .ts.
                        '**/chromium-launch.*',
                        '**/mermaid-renderer.*',
                        '**/playwright-renderer.*',
                      ],
                      message:
                        'Worker-reachable thumbnail code may import only types from Node-only modules.',
                    },
                  ],
                },
              ],
              'unicorn/prefer-node-protocol': 'error',
            },
          },
        ],
      },
      node: true,
      pack: { dts: false, entry: ['src/server.ts'], exports: false, fixedExtension: false },
    }),
    tailwindcss(),
    thumbnailMermaidBundle(),
  ],
  // Favicon files, copied verbatim into dist/public alongside the built
  // assets. Kept under src/ (not the default ./public) so the Docker builder
  // stage — which only COPYs src plus the config files — still ships them.
  publicDir: 'src/public',
  staged: {
    '*': 'vp check --fix',
  },
  // Two test projects under one `vp test run`. `node` is every ordinary
  // test. `workers` runs `*.workers.test.ts` inside workerd, the local
  // Workers runtime, through @cloudflare/vitest-pool-workers, with Miniflare
  // providing the bindings locally; no Cloudflare account is involved. It
  // does not extend the root config, so the app's Vite plugins stay out of
  // the Worker. Bindings added here also need a type in
  // src/workers-test-env.d.ts. TEST_MIGRATIONS carries the shared SQL
  // migrations into the Worker, where tests apply them to the D1 database.
  // The owner password and public base URL are the settings the Worker entry
  // requires; workerd also copies them into process.env, as it does in a
  // deployed Worker.
  test: {
    projects: [
      { extends: true, test: { exclude: ['src/**/*.workers.test.ts'], name: 'node' } },
      {
        plugins: [
          cloudflareTest(async () => ({
            miniflare: {
              bindings: {
                MUNINN_OWNER_PASSWORD: 'a long workers test password',
                MUNINN_PUBLIC_BASE_URL: 'https://muninn.example',
                TEST_MIGRATIONS: await readD1Migrations(MIGRATIONS_DIR),
              },
              compatibilityDate: '2026-08-15',
              compatibilityFlags: ['nodejs_compat'],
              d1Databases: ['MUNINN_DB'],
              r2Buckets: ['MUNINN_BUCKET'],
            },
          })),
        ],
        test: { include: ['src/**/*.workers.test.ts'], name: 'workers' },
      },
    ],
  },
});
