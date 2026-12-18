import type { FC, PropsWithChildren } from 'hono/jsx';

const STYLESHEET_HREF = '/assets/app.css';

// `wide` is for the gallery pages, whose card grid needs the room and which
// wear the Raven ink palette; every other page keeps the narrower measure
// and the reading palette, so a Markdown artifact looks as it always has.
type LayoutProps = PropsWithChildren<{ title: string; wide?: boolean }>;

// Both palettes live in the @theme block in client/styles.css. Neither is
// pure black on pure white: dark pages sit just above black with off-white
// text.
const galleryPalette =
  'bg-raven-paper text-raven-body dark:bg-raven-night dark:text-raven-night-body';
const readingPalette = 'bg-stone-50 text-stone-900 dark:bg-ink-950 dark:text-ink-300';

// Shared server-rendered shell. hono/jsx renders to a string on the server —
// there is no hydration, and no client-side script here in the shell itself.
// (ArtifactPage conditionally adds the locally-bundled highlight and mermaid
// entries, only on md pages whose content actually needs them, and
// SecretPage adds the one-time secret page's script.)
export const Layout: FC<LayoutProps> = ({ title, wide = false, children }) => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="light dark" />
      <title>{title}</title>
      {/* PNG before SVG: Safari has no SVG-favicon support and takes the PNG;
          Chromium and Firefox prefer the SVG via its declared type. */}
      <link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32" />
      <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml" />
      <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" />
      <link rel="stylesheet" href={STYLESHEET_HREF} />
    </head>
    <body class={`min-h-screen antialiased ${wide ? galleryPalette : readingPalette}`}>
      <div
        class={
          wide ? 'mx-auto max-w-6xl px-5 pb-10 sm:px-6 lg:px-10' : 'mx-auto max-w-3xl px-4 py-10'
        }
      >
        {children}
      </div>
    </body>
  </html>
);
