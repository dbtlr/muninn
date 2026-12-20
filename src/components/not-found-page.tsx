import type { FC } from 'hono/jsx';

import { Brand } from './brand.js';
import { inlineCode } from './controls.js';

type NotFoundPageProps = { id: string };

// An unknown id at /a/:id or /view/:id. A reader of /a/:id may have no
// session, so the Muninn mark is plain text, not a link into the gallery.
export const NotFoundPage: FC<NotFoundPageProps> = ({ id }) => (
  <main class="mx-auto max-w-sm pt-16 text-center">
    <Brand element="p" class="mx-auto" />
    <img
      src="/assets/raven-missing.svg"
      alt=""
      width={174}
      height={133}
      class="mx-auto mt-6 block h-auto"
    />
    <h1 class="mt-5 text-[22px] font-semibold text-raven-ink dark:text-raven-title">
      Artifact not found
    </h1>
    <p class="mx-auto mt-2 max-w-72 text-balance">
      Check the link or ask the sender for a new one.
    </p>
    <p class="mt-4 text-raven-meta dark:text-raven-night-meta">
      <span class="text-sm">ID</span> <code class={`${inlineCode} wrap-anywhere`}>{id}</code>
    </p>
  </main>
);
