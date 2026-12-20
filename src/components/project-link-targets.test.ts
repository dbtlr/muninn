import { jsx } from 'hono/jsx';
import { describe, expect, it } from 'vite-plus/test';

import type { Artifact } from '../artifacts/types.js';
import { ArtifactGallery } from './gallery.js';
import { IndexHeader } from './index-header.js';
import { ReadingDocument } from './reading-document.js';

// A project link is a text action (DESIGN.md, Targets): a 42px target on
// phones and 36px from `sm`, with the shared 2px focus ring.
const TARGET_CLASSES = ['min-h-[42px]', 'sm:min-h-9'];
const FOCUS_CLASSES = ['focus-visible:outline-2', 'focus-visible:outline-offset-2'];

const ARTIFACT: Artifact = {
  createdAt: '2026-11-24T23:12:36.000Z',
  description: 'Notes',
  id: 'art-1',
  mediaType: 'text/markdown',
  project: 'side project',
  title: 'Plan',
};

type Anchor = { classes: string[]; href: string; text: string };

// Each anchor whose href starts with one of the prefixes, with its class
// tokens and its visible text.
function anchors(html: string, ...prefixes: string[]): Anchor[] {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gsu)]
    .map(([, attributes = '', inner = '']) => ({
      classes: (/class="([^"]*)"/u.exec(attributes)?.[1] ?? '').split(/\s+/u),
      href: /href="([^"]*)"/u.exec(attributes)?.[1] ?? '',
      text: inner
        .replaceAll(/<[^>]+>/gu, ' ')
        .replaceAll(/\s+/gu, ' ')
        .trim(),
    }))
    .filter((anchor) => prefixes.some((prefix) => anchor.href.startsWith(prefix)));
}

function expectTarget(anchor: Anchor): void {
  expect(anchor.classes).toEqual(expect.arrayContaining([...TARGET_CLASSES, ...FOCUS_CLASSES]));
}

describe('project links', () => {
  it('makes each link in the open project menu a full target, All projects included', async () => {
    const html = await jsx(IndexHeader, {
      basePath: '/',
      projects: [
        { count: 2, name: 'scanner' },
        { count: 1, name: 'side project' },
      ],
      view: { items: [], kind: undefined, kinds: [], projects: [], total: 3 },
    }).toString();
    const menu = /<details\b.*<\/details>/su.exec(html)?.[0] ?? '';
    const links = anchors(menu, '/');

    expect(links.map(({ href, text }) => [href, text])).toEqual([
      ['/', 'All projects 3'],
      ['/p/scanner', 'scanner 2'],
      ['/p/side%20project', 'side project 1'],
    ]);
    links.forEach(expectTarget);
  });

  it('makes the project on a gallery card a full target', async () => {
    const html = await jsx(ArtifactGallery, { artifacts: [ARTIFACT], emptyMessage: '' }).toString();
    const [link] = anchors(html, '/p/');

    expect(link).toMatchObject({ href: '/p/side%20project', text: 'side project' });
    expectTarget(link!);
  });

  it('makes the project on a reading document a full target', async () => {
    const html = await jsx(ReadingDocument, {
      artifact: ARTIFACT,
      content: { text: 'Hello' },
    }).toString();
    const [link] = anchors(html, '/p/');

    expect(link).toMatchObject({ href: '/p/side%20project', text: 'side project' });
    expectTarget(link!);
  });
});
