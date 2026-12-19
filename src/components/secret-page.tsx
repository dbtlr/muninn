import type { FC, PropsWithChildren } from 'hono/jsx';

import { formatTimestamp } from '../format-date.js';
import { Brand } from './brand.js';
import {
  errorText,
  field,
  fieldLabel,
  focusRing,
  segment,
  segmentRow,
  solidButton,
  textAction,
  valueBox,
} from './controls.js';

const SECRET_SCRIPT_SRC = '/assets/secret.js';

const button = `mt-4 w-full px-3 py-2.5 ${solidButton}`;
const title = 'mt-3.5 font-semibold wrap-anywhere text-raven-ink dark:text-raven-title';
const sub = 'mt-0.5 text-sm text-raven-meta dark:text-raven-night-meta';
const fine = 'mt-2.5 text-center text-sm text-raven-meta dark:text-raven-night-meta';
const fineError = `mt-2.5 text-center ${errorText}`;

// `live` shows a secret value or handle, `sealed` holds one unseen, and
// `gone` holds nothing.
type SealTone = 'gone' | 'live' | 'sealed';

const sheet =
  'sheet border border-raven-rule bg-white dark:border-raven-night-rule dark:bg-raven-night-stage';

const sealTones: Record<SealTone, string> = {
  gone: 'border border-dashed border-raven-field dark:border-raven-night-field',
  live: `${sheet} sheet-live border-t-[3px] border-t-raven-amber dark:border-t-raven-night-amber`,
  sealed: sheet,
};

// The folded sheet at the center of every secret view; styles.css draws its
// cut corner and flap. Amber marks it only while a value is on screen.
const Seal: FC<PropsWithChildren<{ tone: SealTone }>> = ({ children, tone }) => (
  <div class={`px-4 py-6 text-center ${sealTones[tone]}`}>{children}</div>
);

type IconShape = 'file' | 'locked' | 'none' | 'open';

const iconPaths: Record<IconShape, string[]> = {
  file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
  locked: ['M5 11h14v9H5z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  none: ['M5 11h14v9H5z', 'M8 11V8a4 4 0 0 1 8 0v3', 'M3 3l18 18'],
  open: ['M5 11h14v9H5z', 'M8 11V8a4 4 0 0 1 7.5-2'],
};

const Icon: FC<{ accent?: boolean; shape: IconShape }> = ({ accent = false, shape }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    class={`mx-auto size-7 fill-none ${accent ? 'stroke-raven-amber dark:stroke-raven-night-amber' : 'stroke-raven-meta dark:stroke-raven-night-meta'}`}
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    {iconPaths[shape].map((d) => (
      <path d={d} />
    ))}
  </svg>
);

// `home` makes the Muninn mark a link to the gallery, for the owner's pages; a
// view link's reader may have no session, so theirs is plain text.
const Shell: FC<PropsWithChildren<{ data?: Record<string, string>; home?: boolean }>> = ({
  children,
  data,
  home = false,
}) => (
  <main class="mx-auto max-w-sm pt-16" {...data}>
    {home ? (
      <Brand element="a" class={`mx-auto ${focusRing}`} />
    ) : (
      <Brand element="p" class="mx-auto" />
    )}
    <div class="mt-6">{children}</div>
  </main>
);

// Read, expired, unknown, and malformed ids all get exactly this, so the
// page never tells anyone whether an id existed.
const UnavailableView: FC<{ hidden?: boolean }> = ({ hidden = false }) => (
  <section id="secret-unavailable" hidden={hidden}>
    <Seal tone="gone">
      <Icon shape="none" />
      <h1 class={title}>Nothing to reveal</h1>
      <p class={sub}>Already read, expired, or never sent</p>
    </Seal>
    <p class={fine}>Ask the sender for a new link.</p>
  </section>
);

export const SecretUnavailablePage: FC = () => (
  <Shell>
    <UnavailableView />
  </Shell>
);

type SecretPageProps = {
  // Shown, as in the mock, as "expires in 23 h".
  expiresIn: string;
  filename: string | null;
  label: string;
};

// A pending secret, sealed until the owner reveals it. Every later view is
// rendered here hidden, and src/client/secret.ts, which holds the key from
// the link's fragment, switches between them. Nothing on the page is secret.
export const SecretPage: FC<SecretPageProps> = ({ expiresIn, filename, label }) => (
  <Shell data={filename === null ? {} : { 'data-filename': filename }}>
    <section id="secret-ready">
      <Seal tone="sealed">
        <Icon shape="locked" />
        <p class="mt-2.5 font-mono tracking-[0.18em] text-raven-meta dark:text-raven-night-meta">
          •••• •••• ••••
        </p>
        <h1 class={title}>{label}</h1>
        {filename === null ? null : <p class={`${sub} font-mono break-all`}>{filename}</p>}
        <p class={sub}>From an agent · expires in {expiresIn}</p>
      </Seal>
      <button id="secret-reveal" type="button" class={button}>
        Reveal once
      </button>
      <p id="secret-notice" class={fineError} role="alert" hidden />
      <p class={fine}>Revealing deletes it from Muninn.</p>
      <noscript>
        <p class={fineError}>Revealing needs JavaScript. Turn it on and reload this page.</p>
      </noscript>
    </section>
    <section id="secret-text" hidden>
      <Seal tone="live">
        <Icon accent shape="open" />
        <h2 class={title}>{label}</h2>
        <pre
          id="secret-value"
          class={`mt-2.5 max-h-80 overflow-auto break-all whitespace-pre-wrap ${valueBox}`}
        />
      </Seal>
      <button id="secret-copy" type="button" class={button}>
        Copy
      </button>
      <p class={fine}>Deleted from Muninn. This page holds the only copy.</p>
    </section>
    <section id="secret-file" hidden>
      <Seal tone="live">
        <Icon accent shape="file" />
        <h2 id="secret-file-name" class={`${title} font-mono break-all`} />
        <p class={sub}>
          <span id="secret-file-size" /> · {label}
        </p>
      </Seal>
      <button id="secret-download" type="button" class={button}>
        Download
      </button>
      <p class={fine}>Deleted from Muninn. Download it now.</p>
    </section>
    <UnavailableView hidden />
    <script src={SECRET_SCRIPT_SRC} type="module" />
  </Shell>
);

// How long an owner's secret may wait unread, as the form offers it.
export const EXPIRY_CHOICES = [
  { label: '1 h', seconds: 3600 },
  { label: '24 h', seconds: 86_400 },
  { label: '7 d', seconds: 604_800 },
] as const;

// The form's Show toggle: a text action whose word sits on the label's
// baseline, at the bottom right of its 42px (36px from `sm`) target.
const maskToggle = `inline-flex min-h-[42px] min-w-[42px] cursor-pointer items-end justify-end pb-0.5 text-sm text-raven-link underline underline-offset-2 sm:min-h-9 sm:min-w-9 dark:text-raven-violet ${focusRing}`;

type NewSecretPageProps = {
  // Shown under the button after a refused create.
  error?: string;
  // The checked expiry, in seconds.
  expires: number;
  // The label to fill in again after a refused create. The secret itself is
  // never filled in again.
  label: string;
};

// The owner's form for a new secret, which an agent redeems by its handle.
export const NewSecretPage: FC<NewSecretPageProps> = ({ error, expires, label }) => (
  <Shell home>
    <form method="post" action="/secrets/new">
      <label for="secret-label" class={fieldLabel}>
        Label
      </label>
      <input
        id="secret-label"
        name="label"
        type="text"
        maxlength={100}
        required
        value={label}
        class={`mt-1 ${field}`}
      />
      <div class="mt-1 flex items-end justify-between">
        <label for="secret-content" class={fieldLabel}>
          Secret
        </label>
        <button
          id="secret-content-toggle"
          type="button"
          aria-controls="secret-content"
          aria-pressed="false"
          hidden
          class={maskToggle}
        >
          Show
        </button>
      </div>
      {/* Masked by styles.css whatever the script does; src/client/secret.ts
          shows the toggle. Masking changes only how the text is drawn, never
          the value the form sends. */}
      <textarea
        id="secret-content"
        name="secret"
        rows={4}
        required
        autocomplete="off"
        spellcheck={false}
        data-masked=""
        class={`mt-1 font-mono ${field}`}
      />
      <fieldset class="mt-4">
        <legend class={fieldLabel}>Expires after</legend>
        <div class={segmentRow}>
          {EXPIRY_CHOICES.map((choice) => (
            <label class={segment}>
              <input
                type="radio"
                name="expires"
                value={String(choice.seconds)}
                checked={choice.seconds === expires}
                class="sr-only"
              />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" class={button}>
        Seal secret
      </button>
      {error === undefined ? null : (
        <p role="alert" class={fineError}>
          {error}
        </p>
      )}
    </form>
    <script src={SECRET_SCRIPT_SRC} type="module" />
  </Shell>
);

type SecretHandlePageProps = {
  expiresAt: string;
  // `sec_<id>.<key>`, shown on this one page and never again.
  handle: string;
  label: string;
};

// The handle of the secret the owner just sealed. Without script, the handle
// is selectable text; src/client/secret.ts shows the Copy handle button.
export const SecretHandlePage: FC<SecretHandlePageProps> = ({ expiresAt, handle, label }) => (
  <Shell home>
    <Seal tone="live">
      <Icon accent shape="locked" />
      <h1 class={title}>{label}</h1>
      <code id="secret-handle" class={`mt-2.5 wrap-anywhere ${valueBox}`}>
        {handle}
      </code>
    </Seal>
    <button id="secret-handle-copy" type="button" class={button} hidden>
      Copy handle
    </button>
    <p class={fine}>
      Shown once. Works once, through Muninn’s MCP, until{' '}
      <time datetime={expiresAt} class="whitespace-nowrap">
        {formatTimestamp(expiresAt)}
      </time>
      .
    </p>
    <p class={fine}>
      <a href="/secrets/new" class={textAction}>
        Create another
      </a>
    </p>
    <script src={SECRET_SCRIPT_SRC} type="module" />
  </Shell>
);
