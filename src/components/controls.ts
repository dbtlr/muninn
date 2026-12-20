// Class lists for the app's shared controls, so each kind of control has one
// look (DESIGN.md, Components): the form controls of the login, API keys, and
// secret pages, the focus ring every page uses, and inline code.
// Fields, solid buttons, and segmented choices are square paper controls,
// so their focus ring stays square; text actions are links, and round it
// with `focusRing`.

// The keyboard focus outline, without a radius: violet by day, lilac after
// dark.
export const focusOutline =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-raven-link dark:focus-visible:outline-raven-violet';

// The ring for links and frame controls: the same outline with 4px corners.
export const focusRing = `rounded-sm ${focusOutline}`;

// Minimum height for controls and project links (DESIGN.md, Targets).
export const tapTarget = 'min-h-[42px] sm:min-h-9';

export const fieldLabel = 'block text-sm text-raven-body dark:text-raven-night-body';

// A text input or textarea on the well, with an edge that shows where to
// type. The caller sets its top margin.
export const field = `block w-full ${tapTarget} border border-raven-field bg-white px-3 py-2 text-raven-ink dark:border-raven-night-field dark:bg-raven-night-stage dark:text-raven-title ${focusOutline}`;

// The one primary action of a view, filled with the link color. It turns to
// the heading color on hover and waits at 60% while busy. The caller sets
// its width, padding, and top margin.
export const solidButton = `cursor-pointer border border-raven-link bg-raven-link font-semibold text-white hover:border-raven-ink hover:bg-raven-ink disabled:cursor-wait disabled:opacity-60 dark:border-raven-violet dark:bg-raven-violet dark:text-raven-night dark:hover:border-raven-title dark:hover:bg-raven-title ${focusOutline}`;

// The look of a text action, without its layout. `textAction` and
// `cornerTextAction` each add one layout to it, so neither carries
// conflicting alignment classes.
const textActionLook = `cursor-pointer text-sm text-raven-link underline underline-offset-2 dark:text-raven-violet ${focusRing}`;

// A secondary action set as an underlined link-colored word.
export const textAction = `inline-flex ${tapTarget} items-center ${textActionLook}`;

// A text action in a square target, with its word at the bottom right, 2px
// above the baseline of a bottom-aligned label beside it. The secret form's
// Show toggle uses it.
export const cornerTextAction = `inline-flex ${tapTarget} min-w-[42px] items-end justify-end pb-0.5 sm:min-w-9 ${textActionLook}`;

// An action that deletes something, such as Revoke.
export const destructiveAction = `inline-flex ${tapTarget} cursor-pointer items-center text-raven-error hover:underline dark:text-raven-night-error ${focusRing}`;

// The row of radio labels that makes a segmented choice, inside one field
// edge on the well. The radio inputs are visually hidden, so the label shows
// the focus ring.
export const segmentRow =
  'mt-1 flex border border-raven-field bg-white dark:border-raven-night-field dark:bg-raven-night-stage';
export const segment = `relative flex ${tapTarget} flex-1 cursor-pointer items-center justify-center border-r border-raven-field text-sm text-raven-body last:border-r-0 has-checked:bg-raven-link has-checked:font-semibold has-checked:text-white has-focus-visible:z-10 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-raven-link dark:border-raven-night-field dark:text-raven-night-body dark:has-checked:bg-raven-violet dark:has-checked:text-raven-night dark:has-focus-visible:outline-raven-violet`;

export const errorText = 'text-sm text-raven-error dark:text-raven-night-error';

// A one-time value shown inside its notice or sheet: a new API key, a secret
// handle, or a revealed secret.
export const valueBox =
  'block rounded-md border border-raven-rule bg-raven-frame p-2.5 text-left font-mono text-sm text-raven-ink select-all dark:border-raven-night-rule dark:bg-raven-night-frame dark:text-raven-title';

// Code inside a sentence, such as an id or a header.
export const inlineCode =
  'rounded-sm bg-raven-frame px-1 py-0.5 font-mono text-[0.875em] text-raven-ink dark:bg-raven-night-frame dark:text-raven-title';
