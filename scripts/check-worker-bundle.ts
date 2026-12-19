import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { z } from 'zod';

import { FORBIDDEN_MODULES } from '../src/worker-forbidden-modules.js';

// Builds the Cloudflare Worker without deploying it and fails if its bundle
// reaches a Node-only module. It sees modules reachable through
// static imports and dynamic imports of a literal specifier. It does not see
// modules resolved at run time, such as through process.getBuiltinModule,
// createRequire, or a computed import(). It exists to catch an accidental
// Node-only dependency, not deliberate evasion.

// The parts of esbuild's metafile, which wrangler writes for the bundle,
// that the check reads: every source file bundled in, and each output's
// remaining imports, such as Node built-ins left to the runtime.
const importSchema = z.object({ external: z.boolean().optional(), path: z.string() });
const moduleSchema = z.object({ imports: z.array(importSchema) });
const metafileSchema = z.object({
  inputs: z.record(z.string(), moduleSchema),
  outputs: z.record(z.string(), moduleSchema),
});

export type Metafile = z.infer<typeof metafileSchema>;

// A built-in is matched with or without its `node:` prefix, since a package
// may import bare `fs`; a package is matched with its subpaths.
function importMatches(specifier: string, forbidden: string): boolean {
  const name = specifier.replace(/^node:/u, '');
  const banned = forbidden.replace(/^node:/u, '');
  return name === banned || name.startsWith(`${banned}/`);
}

// A package that esbuild inlined, found by its directory in node_modules.
function inputMatches(path: string, forbidden: string): boolean {
  return !forbidden.startsWith('node:') && `/${path}`.includes(`/node_modules/${forbidden}/`);
}

// The Workers Playwright fork uses workerd's fs compatibility layer,
// node:fs and node:fs/promises. Wrangler also rewrites its require('fs')
// through a virtual module. Allow each spelling only with a known importer,
// including every caller of the shim. Nested packages have their own
// node_modules boundary.
const PLAYWRIGHT_FS_SPECIFIERS = ['fs', 'node:fs', 'fs/promises', 'node:fs/promises'];

function onlyPlaywrightImports(inputs: Metafile['inputs'], specifier: string): boolean {
  const importers = Object.entries(inputs)
    .filter(([, module]) => module.imports.some(({ path }) => path === specifier))
    .map(([name]) => name);
  return (
    importers.length > 0 &&
    importers.every((name) => {
      if (name === `node-built-in-modules:${specifier}`) {
        return onlyPlaywrightImports(inputs, name);
      }
      return (
        `/${name}`.split('/node_modules/').at(-1)?.startsWith('@cloudflare/playwright/') === true
      );
    })
  );
}

// Each forbidden module the bundle imports or inlines, with how it got in.
export function forbiddenImports(metafile: Metafile): string[] {
  const found = new Set<string>();
  const allowedFs = new Set(
    PLAYWRIGHT_FS_SPECIFIERS.filter((name) => onlyPlaywrightImports(metafile.inputs, name)),
  );
  for (const { imports } of Object.values(metafile.outputs)) {
    for (const { path } of imports) {
      if (allowedFs.has(path)) {
        continue;
      }
      for (const forbidden of FORBIDDEN_MODULES) {
        if (importMatches(path, forbidden)) {
          found.add(`${forbidden} (imports ${path})`);
        }
      }
    }
  }
  for (const path of Object.keys(metafile.inputs)) {
    for (const forbidden of FORBIDDEN_MODULES) {
      if (inputMatches(path, forbidden)) {
        found.add(`${forbidden} (bundled from node_modules)`);
      }
    }
  }
  return [...found].toSorted();
}

// The repository root, which holds wrangler.jsonc, and the local wrangler,
// run with this Node so the check works without node_modules/.bin on PATH.
const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const WRANGLER = join(REPO_ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');

// Builds the Worker as `wrangler deploy` would, without uploading it, and
// reads its metafile. The assets directory must exist, so run `vite build`
// first; `pnpm worker:check` does.
async function buildMetafile(): Promise<Metafile> {
  const outdir = await mkdtemp(join(tmpdir(), 'muninn-worker-bundle-'));
  try {
    const metafilePath = join(outdir, 'meta.json');
    await promisify(execFile)(
      process.execPath,
      [WRANGLER, 'deploy', '--dry-run', '--outdir', outdir, '--metafile', metafilePath],
      { cwd: REPO_ROOT, maxBuffer: 16 * 1024 * 1024 },
    );
    return metafileSchema.parse(JSON.parse(await readFile(metafilePath, 'utf8')));
  } finally {
    await rm(outdir, { force: true, recursive: true });
  }
}

async function main(): Promise<void> {
  const found = forbiddenImports(await buildMetafile());
  if (found.length > 0) {
    throw new Error(
      `The Worker bundle reaches Node-only modules:\n${found.map((line) => `  ${line}`).join('\n')}`,
    );
  }
  process.stdout.write('The Worker bundle passed the Node-only import check.\n');
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
