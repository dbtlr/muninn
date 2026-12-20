import type { FC } from 'hono/jsx';

import { Brand } from './brand.js';
import { errorText, field, fieldLabel, solidButton } from './controls.js';

type LoginPageProps = {
  // Shown above the form after a refused attempt.
  error?: string;
  // Where a successful login returns to; already checked to be a local path.
  next: string;
};

// The owner's password form: a plain form POST, so it works without script.
// There is no username field because there is only one owner.
export const LoginPage: FC<LoginPageProps> = ({ error, next }) => (
  <main class="mx-auto max-w-sm pt-16">
    <img
      src="/assets/raven-login.svg"
      alt=""
      width={350}
      height={162}
      class="mx-auto block h-auto max-w-full"
    />
    <Brand element="h1" class="mx-auto mt-3" />
    <form method="post" action="/login" class="mt-6">
      <input type="hidden" name="next" value={next} />
      <label for="password" class={fieldLabel}>
        Password
      </label>
      <input
        id="password"
        name="password"
        type="password"
        autocomplete="current-password"
        required
        autofocus
        class={`mt-1 ${field}`}
      />
      {error === undefined ? null : (
        <p role="alert" class={`mt-2 ${errorText}`}>
          {error}
        </p>
      )}
      <button type="submit" class={`mt-4 w-full px-3 py-2.5 ${solidButton}`}>
        Log in
      </button>
    </form>
  </main>
);
