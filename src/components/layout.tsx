import type { FC, PropsWithChildren } from 'hono/jsx';

const STYLESHEET_HREF = '/assets/app.css';

// Every variant wears the Raven ink palette (DESIGN.md, Layout). `gallery`
// is for the gallery pages, whose card grid needs the room. `viewer` fills
// the window with no measure or padding, so the viewer's bar and stage reach
// every edge. `document` is a Markdown or text artifact at its own link, and
// the reading page sets its own measure. `column`, the default, is the
// narrower single column of the login, API keys, secret, and not-found pages.
type LayoutVariant = 'column' | 'document' | 'gallery' | 'viewer';
type LayoutProps = PropsWithChildren<{ title: string; variant?: LayoutVariant }>;

// The palette lives in the @theme block in client/styles.css. Neither ground
// is pure black or pure white: dark pages sit just above black with
// off-white text.
const palette = 'bg-raven-paper text-raven-body dark:bg-raven-night dark:text-raven-night-body';

const Body: FC<PropsWithChildren<{ variant: LayoutVariant }>> = ({ children, variant }) => {
  switch (variant) {
    case 'document': {
      return <body class={`min-h-screen antialiased ${palette}`}>{children}</body>;
    }
    case 'gallery': {
      return (
        <body class={`min-h-screen antialiased ${palette}`}>
          <div class="mx-auto max-w-6xl px-5 pb-10 sm:px-6 lg:px-10">{children}</div>
        </body>
      );
    }
    case 'viewer': {
      return (
        <body class={`flex h-dvh flex-col overflow-hidden antialiased ${palette}`}>{children}</body>
      );
    }
    case 'column': {
      return (
        <body class={`min-h-screen antialiased ${palette}`}>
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
export const Layout: FC<LayoutProps> = ({ title, variant = 'column', children }) => (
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
