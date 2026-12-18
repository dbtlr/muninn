import type { FC, PropsWithChildren } from 'hono/jsx';

const STYLESHEET_HREF = '/assets/app.css';

// `gallery` is for the gallery pages, whose card grid needs the room and
// which wear the Raven ink palette. `viewer` wears the same palette but fills
// the window with no measure or padding, so the viewer's bar and stage
// reach every edge. `document` is a Markdown or text artifact at its own
// link: the Raven ink palette, with the reading page setting its own
// measure. `reading`, the default, keeps the narrower measure and the older
// stone palette for the login, key, secret, and not-found pages.
type LayoutVariant = 'document' | 'gallery' | 'reading' | 'viewer';
type LayoutProps = PropsWithChildren<{ title: string; variant?: LayoutVariant }>;

// Both palettes live in the @theme block in client/styles.css. Neither is
// pure black on pure white: dark pages sit just above black with off-white
// text.
const galleryPalette =
  'bg-raven-paper text-raven-body dark:bg-raven-night dark:text-raven-night-body';
const readingPalette = 'bg-stone-50 text-stone-900 dark:bg-ink-950 dark:text-ink-300';

const Body: FC<PropsWithChildren<{ variant: LayoutVariant }>> = ({ children, variant }) => {
  switch (variant) {
    case 'document': {
      return <body class={`min-h-screen antialiased ${galleryPalette}`}>{children}</body>;
    }
    case 'gallery': {
      return (
        <body class={`min-h-screen antialiased ${galleryPalette}`}>
          <div class="mx-auto max-w-6xl px-5 pb-10 sm:px-6 lg:px-10">{children}</div>
        </body>
      );
    }
    case 'viewer': {
      return (
        <body class={`flex h-dvh flex-col overflow-hidden antialiased ${galleryPalette}`}>
          {children}
        </body>
      );
    }
    case 'reading': {
      return (
        <body class={`min-h-screen antialiased ${readingPalette}`}>
          <div class="mx-auto max-w-3xl px-4 py-10">{children}</div>
        </body>
      );
    }
    default: {
      const _exhaustive: never = variant;
      return _exhaustive;
    }
  }
};

// Shared server-rendered shell. hono/jsx renders to a string on the server —
// there is no hydration, and no client-side script here in the shell itself.
// (ReadingDocument conditionally adds the locally-bundled highlight and mermaid
// entries, only on md pages whose content actually needs them, SecretPage
// adds the one-time secret page's script, and ViewerPage adds the viewer's.)
export const Layout: FC<LayoutProps> = ({ title, variant = 'reading', children }) => (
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
    <Body variant={variant}>{children}</Body>
  </html>
);
