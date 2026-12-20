import { initialize, run } from 'mermaid';
import type { MermaidConfig } from 'mermaid';

import { readableMinWidth } from './diagram-size.js';

// One of the app's client-side scripts (with highlight.ts), loaded only on
// pages whose rendered markdown actually contains a ```mermaid fence — see
// `hasMermaid` in src/markdown.ts and its use in
// src/components/reading-document.tsx. markdown.ts's renderer already
// emitted each diagram's source, text-escaped, as `<pre class="mermaid">`;
// `run()` finds exactly that selector and replaces each one's
// contents with its rendered SVG.
//
// Theme follows `prefers-color-scheme`, decided once at init rather than
// re-rendering on a live scheme change — the rest of this app (shiki's dual
// CSS-variable themes, Tailwind's `dark:` variant) already
// treats color scheme as fixed for the life of a page view, so matching that
// is simpler and consistent, not a compromise.
const prefersDark = globalThis.matchMedia('(prefers-color-scheme: dark)').matches;

// The Mermaid theme for each color scheme. The thumbnail renderer draws with
// the dark one (DIAGRAM_THEME in src/thumbnails/mermaid-renderer.ts).
const DIAGRAM_THEMES = { dark: 'dark', light: 'default' } as const satisfies Record<
  'dark' | 'light',
  MermaidConfig['theme']
>;

initialize({
  securityLevel: 'strict',
  startOnLoad: false,
  theme: prefersDark ? DIAGRAM_THEMES.dark : DIAGRAM_THEMES.light,
});

// Each diagram fits the column, but stops shrinking at a readable size and
// scrolls in its own box past that (see diagram-size.ts and styles.css).
// A fence mermaid cannot parse shows its error in place and must not stop
// the others from being sized. The selector is mermaid's default, named
// here so the call states what it draws.
await run({ querySelector: '.mermaid', suppressErrors: true });
for (const svg of document.querySelectorAll<SVGSVGElement>('.mermaid svg')) {
  const minWidth = readableMinWidth(svg.style.maxWidth);
  if (minWidth !== undefined) {
    svg.style.minWidth = minWidth;
  }
}
