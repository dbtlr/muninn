import type { FC } from 'hono/jsx';

import { Brand } from './brand.js';
import { inlineCode } from './controls.js';

type NotFoundPageProps = { id: string };

// An unknown id at /a/:id or /view/:id. A reader of /a/:id may have no
// session, so the Muninn mark is plain text, not a link into the gallery.
// The empty page is the secret pages' folded sheet, drawn dashed.
export const NotFoundPage: FC<NotFoundPageProps> = ({ id }) => (
  <main class="mx-auto max-w-sm pt-16 text-center">
    <Brand element="p" class="mx-auto" />
    <svg
      aria-hidden="true"
      viewBox="0 0 64 80"
      width="64"
      height="80"
      stroke-dasharray="4 3"
      class="mx-auto mt-8 block fill-none stroke-raven-field dark:stroke-raven-night-field"
    >
      <path d="M.5 .5H47.5L63.5 16.5V79.5H.5Z M47.5 .5V16.5H63.5" />
    </svg>
    <h1 class="mt-5 text-[22px] font-semibold text-raven-ink dark:text-raven-title">
      Artifact not found
    </h1>
    <p class="mt-2">
      No artifact exists with id <code class={`${inlineCode} wrap-anywhere`}>{id}</code>. It may
      have been removed, or the link may be incorrect.
    </p>
  </main>
);
