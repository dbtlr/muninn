import { describe, expect, it } from 'vite-plus/test';

import { forbiddenImports } from '../scripts/check-worker-bundle.js';
import type { Metafile } from '../scripts/check-worker-bundle.js';

function metafile({
  imports = [],
  inputs = [],
}: {
  imports?: string[];
  inputs?: string[];
}): Metafile {
  return {
    inputs: Object.fromEntries(inputs.map((path) => [path, { imports: [] }])),
    outputs: {
      'worker.js': { imports: imports.map((path) => ({ external: true, path })) },
      'worker.js.map': { imports: [] },
    },
  };
}

describe('forbiddenImports', () => {
  it('accepts a bundle that imports only what the Worker may use', () => {
    expect(
      forbiddenImports(
        metafile({
          imports: ['node:crypto', 'node:buffer'],
          inputs: ['src/worker.ts', 'node_modules/.pnpm/hono@4/node_modules/hono/dist/index.js'],
        }),
      ),
    ).toEqual([]);
  });

  it('finds a Node built-in import, with or without its prefix', () => {
    expect(
      forbiddenImports(metafile({ imports: ['node:sqlite', 'fs/promises', 'node:crypto'] })),
    ).toEqual([
      'node:fs (imports fs/promises)',
      'node:fs/promises (imports fs/promises)',
      'node:sqlite (imports node:sqlite)',
    ]);
  });

  it('allows only the Cloudflare Playwright package to import fs directly or through Wrangler', () => {
    const bundle = metafile({ imports: ['node:fs', 'fs'] });
    bundle.inputs['node_modules/.pnpm/a/node_modules/@cloudflare/playwright/lib/browser.js'] = {
      imports: [{ path: 'node:fs' }, { path: 'node-built-in-modules:fs' }],
    };
    bundle.inputs['node-built-in-modules:fs'] = { imports: [{ path: 'fs' }] };
    expect(forbiddenImports(bundle)).toEqual([]);
    bundle.inputs['src/worker.ts'] = { imports: [{ path: 'node:fs' }] };
    expect(forbiddenImports(bundle)).toContain('node:fs (imports node:fs)');
    bundle.inputs['src/worker.ts'] = { imports: [{ path: 'node-built-in-modules:fs' }] };
    expect(forbiddenImports(bundle)).toContain('node:fs (imports fs)');
  });

  it('allows the Cloudflare Playwright package to import fs/promises, and nothing else to', () => {
    const bundle = metafile({ imports: ['node:fs/promises'] });
    bundle.inputs['node_modules/@cloudflare/playwright/lib/a.js'] = {
      imports: [{ path: 'node:fs/promises' }],
    };
    expect(forbiddenImports(bundle)).toEqual([]);
    bundle.inputs['src/worker.ts'] = { imports: [{ path: 'node:fs/promises' }] };
    expect(forbiddenImports(bundle)).toEqual([
      'node:fs (imports node:fs/promises)',
      'node:fs/promises (imports node:fs/promises)',
    ]);
  });

  it('still rejects unknown importers and packages nested under Playwright', () => {
    const bundle = metafile({ imports: ['node:fs', 'fs'] });
    bundle.inputs['node_modules/@cloudflare/playwright/node_modules/other/index.js'] = {
      imports: [{ path: 'node:fs' }],
    };
    expect(forbiddenImports(bundle)).toEqual(['node:fs (imports fs)', 'node:fs (imports node:fs)']);
  });

  it('does not trust a project directory named like the Cloudflare package', () => {
    const bundle = metafile({ imports: ['node:fs'] });
    bundle.inputs['@cloudflare/playwright/local.ts'] = { imports: [{ path: 'node:fs' }] };
    expect(forbiddenImports(bundle)).toEqual(['node:fs (imports node:fs)']);
  });

  it('finds a Node-only package that the bundle inlined', () => {
    expect(
      forbiddenImports(
        metafile({
          inputs: [
            'node_modules/.pnpm/umzug@3.8.3/node_modules/umzug/lib/index.js',
            'node_modules/.pnpm/@hono+node-server@2.0.11/node_modules/@hono/node-server/dist/index.mjs',
            'node_modules/playwright-core/index.mjs',
          ],
        }),
      ),
    ).toEqual([
      '@hono/node-server (bundled from node_modules)',
      'playwright-core (bundled from node_modules)',
      'umzug (bundled from node_modules)',
    ]);
  });

  it('does not mistake a package whose name only starts the same way', () => {
    expect(
      forbiddenImports(
        metafile({
          imports: ['fsevents'],
          inputs: ['node_modules/umzug-extra/index.js', 'src/umzug/notes.ts'],
        }),
      ),
    ).toEqual([]);
  });
});
