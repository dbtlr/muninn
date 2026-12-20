import { jsx } from 'hono/jsx';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import type { ApiKeySummary } from '../auth/types.js';
import { ApiKeysPage } from './api-keys-page.js';

// Late in the UTC day, so a host far east of UTC would already show the
// next calendar date.
const KEYS: ApiKeySummary[] = [
  {
    createdAt: '2026-11-24T23:12:36.000Z',
    id: 'key-1',
    lastUsedAt: '2026-12-19T17:42:08.000Z',
    name: 'Workbench',
  },
  { createdAt: '2026-10-06T14:20:51.000Z', id: 'key-2', lastUsedAt: null, name: 'Archive' },
];

async function renderPage(keys = KEYS): Promise<string> {
  return jsx(ApiKeysPage, { keys, mcpUrl: 'https://muninn.test/mcp' }).toString();
}

// The markup of each key's row, in order.
function rows(html: string): string[] {
  return [...html.matchAll(/<tr\b[^>]*>(?:(?!<\/tr>)[\s\S])*<\/tr>/gu)].map((m) => m[0]).slice(1);
}

function text(html: string): string {
  return html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

describe('ApiKeysPage key rows', () => {
  const originalTimeZone = process.env.TZ;

  beforeEach(() => {
    process.env.TZ = 'Pacific/Kiritimati';
  });

  afterEach(() => {
    if (originalTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTimeZone;
    }
  });

  it('labels each timestamp in its own cell, with the short UTC date for phones', async () => {
    const [workbench, archive] = rows(await renderPage());

    expect(text(workbench!)).toBe(
      'Workbench Created 2026-11-24 Nov 24, 2026 23:12:36 UTC Last used 2026-12-19 Dec 19, 2026 17:42:08 UTC Revoke',
    );
    expect(text(archive!)).toBe(
      'Archive Created 2026-10-06 Oct 6, 2026 14:20:51 UTC Last used Never Revoke',
    );
  });

  it('shows the phone labels and short dates only below sm, and the numeric date only from sm', async () => {
    const [workbench] = rows(await renderPage());

    expect(workbench).toMatch(/<span class="[^"]*\bsm:hidden\b[^"]*">Created<\/span>/u);
    expect(workbench).toMatch(/<span class="[^"]*\bsm:hidden\b[^"]*">Last used<\/span>/u);
    expect(workbench).toMatch(/<span class="[^"]*\bsm:hidden\b[^"]*">Nov 24, 2026<\/span>/u);
    expect(workbench).toMatch(/<span class="[^"]*\bmax-sm:hidden\b[^"]*">2026-11-24<\/span>/u);
    expect(workbench).toContain('<time datetime="2026-11-24T23:12:36.000Z"');
  });

  it('keeps one Revoke form per key and one Revoke all form', async () => {
    const html = await renderPage();

    expect(html.match(/action="\/keys\/key-1\/revoke"/gu)).toHaveLength(1);
    expect(html.match(/action="\/keys\/key-2\/revoke"/gu)).toHaveLength(1);
    expect(html.match(/action="\/keys\/revoke-all"/gu)).toHaveLength(1);
  });

  it('shows the empty state without a table', async () => {
    const html = await renderPage([]);

    expect(html).toContain('No keys yet.');
    expect(html).not.toContain('<table');
    expect(html).not.toContain('revoke-all');
  });
});
