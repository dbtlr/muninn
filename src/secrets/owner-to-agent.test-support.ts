import { expect, it } from 'vite-plus/test';
import { z } from 'zod';

import { mcpCall, toolResponseSchema } from '../mcp/http.test-support.js';

type OwnerApp = {
  baseUrl: string;
  logIn: () => Promise<string>;
  request: (path: string, init?: RequestInit) => Response | Promise<Response>;
};

export function ownerToAgentContract({ baseUrl, logIn, request }: OwnerApp): void {
  it('lets the owner seal a secret for a single download by an agent', async () => {
    const label = 'Transfer fixture';
    const secret = crypto.randomUUID();
    const path = '/secrets/new';
    const form = (fields: Record<string, string>, cookie?: string): RequestInit => ({
      body: new URLSearchParams(fields).toString(),
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: baseUrl,
        ...(cookie && { Cookie: cookie }),
      },
      method: 'POST',
    });
    const fields = { expires: '3600', label, secret };
    expect((await request(path)).status).toBe(302);
    expect((await request(path, form(fields))).status).toBe(401);

    const session = await logIn();
    const owner = { Cookie: session };
    const initial = await request(path, { headers: owner });
    expect(initial.status).toBe(200);
    expect(initial.headers.get('referrer-policy')).toBe('same-origin');
    const retry = await request(path, form({ ...fields, label: '' }, session));
    expect(retry.status).toBe(400);
    expect(retry.headers.get('referrer-policy')).toBe('same-origin');

    // Both forms carry the one-time result to the next page in a short-lived cookie.
    async function submit(page: string, values: Record<string, string>) {
      const created = await request(page, form(values, session));
      expect(created.status).toBe(303);
      expect(created.headers.get('location') === page).toBe(true);
      const cookie = created.headers.get('set-cookie')?.split(';')[0];
      if (!cookie) {
        throw new Error('Expected a one-time result cookie');
      }
      const shown = await request(page, { headers: { Cookie: `${session}; ${cookie}` } });
      expect(shown.status).toBe(200);
      expect(shown.headers.get('set-cookie')?.includes('Max-Age=0')).toBe(true);
      return shown;
    }

    const sealed = await submit(path, fields);
    expect(sealed.headers.get('referrer-policy')).toBe('no-referrer');
    const body = await sealed.text();
    expect(body.includes(secret)).toBe(false);
    const match = /sec_([\w-]{22})\.([\w-]{43})/u.exec(body);
    if (!match) {
      throw new Error('Expected the owner to receive a handle');
    }
    const [handle, id, key] = match;

    // Check the whole response before parsing. Keep values out of assertion output.
    function expectPrivate(text: string) {
      expect(text.includes(secret)).toBe(false);
      expect(text.includes(key!)).toBe(false);
    }

    const refreshed = await request(path, { headers: owner });
    expect(refreshed.status).toBe(200);
    expectPrivate(await refreshed.text());

    const claim = { arguments: { handle }, name: 'claim_secret' };
    const status = { arguments: { ref: handle }, name: 'secret_status' };
    async function expectKeyRequired(tool: object, headers?: Record<string, string>) {
      const refused = await request('/mcp', mcpCall('tools/call', tool, headers));
      expect(refused.status).toBe(401);
      expectPrivate(await refused.text());
    }
    await expectKeyRequired(claim);
    await expectKeyRequired(claim, owner);
    await expectKeyRequired(status);
    await expectKeyRequired(status, owner);

    const keys = await (await submit('/keys', { name: 'Transfer agent' })).text();
    const apiKey = /art_[\w-]{43}/u.exec(keys)?.[0];
    if (!apiKey) {
      throw new Error('Expected an API key');
    }
    const bearer = { Authorization: `Bearer ${apiKey}` };
    async function call(tool: object): Promise<unknown> {
      const response = await request('/mcp', mcpCall('tools/call', tool, bearer));
      expect(response.status).toBe(200);
      const text = await response.text();
      expectPrivate(text);
      const { result } = toolResponseSchema.parse(JSON.parse(text));
      expect(result.isError).toBeUndefined();
      return JSON.parse(result.content[0]!.text);
    }

    await expect(call(status)).resolves.toEqual({ id, status: 'pending' });
    const gallery = await request('/', { headers: owner });
    expect(gallery.status).toBe(200);
    const html = await gallery.text();
    expectPrivate(html);
    expect(html.includes(label)).toBe(false);
    await expect(call({ arguments: {}, name: 'list_artifacts' })).resolves.toEqual([]);

    const { downloadUrl } = z
      .strictObject({
        downloadUrl: z.url(),
        expiresAt: z.iso.datetime(),
      })
      .parse(await call(claim));
    expect(downloadUrl.startsWith(`${baseUrl}/s/download/`)).toBe(true);
    const download = downloadUrl.slice(baseUrl.length);
    const opened = await request(download);
    expect(opened.status).toBe(302);
    expectPrivate(await opened.text());
    await expect(call(status)).resolves.toEqual({ id, status: 'pending' });

    const first = await request(download, { method: 'POST' });
    expect(first.status).toBe(200);
    const bytes = new Uint8Array(await first.arrayBuffer());
    const expected = new TextEncoder().encode(secret);
    expect(bytes.length).toBe(expected.length);
    expect(bytes.every((byte, index) => byte === expected[index])).toBe(true);
    await expect(call(status)).resolves.toEqual({ id, status: 'read' });

    const repeated = await request(download, { method: 'POST' });
    expect(repeated.status).toBe(404);
    expect((await repeated.arrayBuffer()).byteLength).toBe(0);
  });
}
