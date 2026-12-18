// The decisions behind the image viewer's script (see viewer.ts), kept free
// of the DOM so they can be tested on their own.

export type Size = { height: number; width: number };

export type CloseAction = { kind: 'back' } | { href: string; kind: 'navigate' };

// Gallery pages are the home page and the project pages. Coming back to one
// through history restores its scroll position and its kind filter.
function isGalleryPath(pathname: string): boolean {
  return pathname === '/' || pathname.startsWith('/p/');
}

function parsedUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

// Where Close and Esc lead. A viewer opened from one of this instance's
// galleries goes back to it. Any other arrival, such as a pasted link or a
// new tab, goes to the artifact's project board instead.
export function closeAction(input: {
  fallbackHref: string;
  historyLength: number;
  origin: string;
  referrer: string;
}): CloseAction {
  const referrer = parsedUrl(input.referrer);
  if (
    referrer !== undefined &&
    referrer.origin === input.origin &&
    isGalleryPath(referrer.pathname) &&
    input.historyLength > 1
  ) {
    return { kind: 'back' };
  }
  return { href: input.fallbackHref, kind: 'navigate' };
}

// The viewer decides on first load whether Close goes back, and keeps the
// decision in its history entry. Deciding later would misread history.length,
// which also counts entries after this one once the reader has left and come
// back with the browser's Back button.
const CLOSE_GOES_BACK = 'muninnViewerCloseGoesBack';

export function rememberedCloseGoesBack(state: unknown): boolean | undefined {
  if (typeof state !== 'object' || state === null || !(CLOSE_GOES_BACK in state)) {
    return undefined;
  }
  return Object.getOwnPropertyDescriptor(state, CLOSE_GOES_BACK)?.value === true;
}

export function withCloseGoesBack(state: unknown, goesBack: boolean): Record<string, unknown> {
  const kept = typeof state === 'object' && state !== null ? { ...state } : {};
  return { ...kept, [CLOSE_GOES_BACK]: goesBack };
}

// Whether the image is shown smaller than its intrinsic size, so that an
// actual-size view would show more. A pixel of rounding does not count.
export function offersActualSize(input: { natural: Size; shown: Size }): boolean {
  const { natural, shown } = input;
  if (natural.width === 0 || natural.height === 0) {
    return false;
  }
  return natural.width > shown.width + 1 || natural.height > shown.height + 1;
}

export function formatDimensions(size: Size): string {
  return `${String(size.width)} × ${String(size.height)}`;
}
