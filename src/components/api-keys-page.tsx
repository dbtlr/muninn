import type { FC } from 'hono/jsx';

import type { ApiKeySummary } from '../auth/types.js';
import { formatTimestamp } from '../format-date.js';
import { Brand } from './brand.js';
import {
  destructiveAction,
  errorText,
  field,
  focusRing,
  inlineCode,
  solidButton,
  valueBox,
} from './controls.js';

type ApiKeysPageProps = {
  // A key created by the POST that redirected here. Its secret is shown
  // once and never again, because only its hash is stored.
  created?: { key: string; name: string };
  // Shown above the create form after a refused request.
  error?: string;
  keys: ApiKeySummary[];
  // The absolute /mcp URL that agents connect to.
  mcpUrl: string;
};

const muted = 'text-sm text-raven-meta dark:text-raven-night-meta';

// A table timestamp wraps only between its date and its time, so a phone
// shows "2026-09-29" above "12:00:05 UTC" and never splits either.
const Timestamp: FC<{ iso: string }> = ({ iso }) => {
  const [date, time] = formatTimestamp(iso).split(/ (.*)/u);
  return (
    <time datetime={iso}>
      <span class="whitespace-nowrap">{date}</span> <span class="whitespace-nowrap">{time}</span>
    </time>
  );
};

// The owner's API keys for /mcp: plain form POSTs, so it works without
// script. Creating a key shows its secret once; revoking deletes it, and
// revoking all is the recovery path after a suspected leak.
export const ApiKeysPage: FC<ApiKeysPageProps> = ({ created, error, keys, mcpUrl }) => (
  <main>
    <Brand element="a" class={focusRing} />
    <h1 class="mt-6 text-xl font-semibold text-raven-ink dark:text-raven-title">API keys</h1>
    <p class={`mt-2 ${muted}`}>
      Agents send a key to <code class={`${inlineCode} wrap-anywhere`}>{mcpUrl}</code> as{' '}
      <code class={inlineCode}>Authorization: Bearer &lt;key&gt;</code>.
    </p>
    {created === undefined ? null : (
      <section class="mt-6 border border-l-[3px] border-raven-amber p-4 dark:border-raven-night-amber">
        <p class="text-sm text-raven-ink dark:text-raven-title">
          New key for <strong class="font-semibold wrap-anywhere">{created.name}</strong>. Copy it
          now: it is not shown again.
        </p>
        <code class={`mt-2 break-all ${valueBox}`}>{created.key}</code>
      </section>
    )}
    <form method="post" action="/keys" class="mt-6 flex flex-wrap items-end gap-3">
      <label
        for="name"
        class="flex flex-[1_1_200px] flex-col gap-1 text-sm text-raven-body sm:flex-none sm:basis-60 dark:text-raven-night-body"
      >
        Name
        <input
          id="name"
          name="name"
          type="text"
          maxlength={100}
          required
          class={`text-base ${field}`}
        />
      </label>
      <button type="submit" class={`min-h-[42px] px-3 py-2 ${solidButton}`}>
        Create key
      </button>
    </form>
    {error === undefined ? null : (
      <p role="alert" class={`mt-2 ${errorText}`}>
        {error}
      </p>
    )}
    {keys.length === 0 ? (
      <p class={`mt-6 ${muted}`}>No keys yet.</p>
    ) : (
      <table class="mt-6 w-full text-left text-sm">
        <thead class={muted}>
          <tr>
            <th class="py-1 pr-3 font-normal">Name</th>
            <th class="py-1 pr-3 font-normal">Created</th>
            <th class="py-1 pr-3 font-normal">Last used</th>
            <th />
          </tr>
        </thead>
        <tbody class="text-raven-body tabular-nums dark:text-raven-night-body">
          {keys.map((key) => (
            <tr key={key.id} class="border-t border-raven-rule dark:border-raven-night-rule">
              <td class="py-2 pr-3 wrap-anywhere text-raven-ink dark:text-raven-title">
                {key.name}
              </td>
              <td class="py-2 pr-3">
                <Timestamp iso={key.createdAt} />
              </td>
              <td class="py-2 pr-3">
                {key.lastUsedAt === null ? 'Never' : <Timestamp iso={key.lastUsedAt} />}
              </td>
              <td class="text-right">
                <form method="post" action={`/keys/${encodeURIComponent(key.id)}/revoke`}>
                  <button type="submit" class={destructiveAction}>
                    Revoke
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
    {keys.length === 0 ? null : (
      <form method="post" action="/keys/revoke-all" class="mt-4 text-right text-sm">
        <button type="submit" class={destructiveAction}>
          Revoke all keys
        </button>
      </form>
    )}
  </main>
);
