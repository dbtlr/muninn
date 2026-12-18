// The viewer's script (see components/viewer-page.tsx). The page works
// without it: every crumb and action is a link. This adds Esc and a Close
// that goes back to the gallery the viewer came from, and for an image the
// actual-size toggle, its dimensions, and the loading and failed states. A
// PDF, HTML page, Markdown document, or text file has none of those
// elements, so only Esc and Close apply.
// viewer-controls.ts makes the decisions.

import {
  closeAction,
  formatDimensions,
  offersActualSize,
  rememberedCloseGoesBack,
  withCloseGoesBack,
} from './viewer-controls.js';

const image = document.querySelector<HTMLImageElement>('[data-viewer-image]');
const stage = document.querySelector<HTMLElement>('[data-viewer-stage]');
const close = document.querySelector<HTMLAnchorElement>('[data-viewer-close]');
const zoom = document.querySelector<HTMLButtonElement>('[data-viewer-zoom]');
const size = document.querySelector<HTMLElement>('[data-viewer-size]');
const loading = document.querySelector<HTMLElement>('[data-viewer-loading]');
const failed = document.querySelector<HTMLElement>('[data-viewer-failed]');

// Classes that fit the image to the stage. Actual size swaps them for
// max-w-none, which also lifts Tailwind's base `img { max-width: 100% }`, so
// the image shows at its intrinsic size and the stage scrolls.
const FIT_CLASSES = ['max-h-full', 'max-w-full'];
const ACTUAL_CLASSES = ['max-w-none'];

// Decided once, on this entry's first load, and kept in the entry so a
// later visit through Back or Forward reads the same answer.
function closeGoesBack(): boolean {
  const remembered = rememberedCloseGoesBack(history.state);
  if (remembered !== undefined) {
    return remembered;
  }
  const goesBack =
    closeAction({
      fallbackHref: close?.href ?? '/',
      historyLength: history.length,
      origin: location.origin,
      referrer: document.referrer,
    }).kind === 'back';
  history.replaceState(withCloseGoesBack(history.state, goesBack), '');
  return goesBack;
}

const goesBack = closeGoesBack();

// True from the first Close or Esc until the page is shown again, so a
// double-click cannot queue a second step back past the gallery.
let leaving = false;

function leave(): void {
  if (close === null || leaving) {
    return;
  }
  leaving = true;
  if (goesBack) {
    history.back();
  } else {
    location.assign(close.href);
  }
}

window.addEventListener('pageshow', () => {
  leaving = false;
});

function isActualSize(): boolean {
  return zoom?.getAttribute('aria-pressed') === 'true';
}

function showActualSize(actual: boolean): void {
  if (image === null || zoom === null) {
    return;
  }
  for (const name of FIT_CLASSES) {
    image.classList.toggle(name, !actual);
  }
  for (const name of ACTUAL_CLASSES) {
    image.classList.toggle(name, actual);
  }
  image.classList.toggle('cursor-zoom-in', !actual);
  image.classList.toggle('cursor-zoom-out', actual);
  zoom.setAttribute('aria-pressed', String(actual));
  zoom.title = actual ? 'Fit to window' : 'Actual size';
  zoom.setAttribute('aria-label', zoom.title);
  for (const icon of zoom.querySelectorAll<SVGElement>('[data-icon]')) {
    icon.toggleAttribute('hidden', (icon.dataset.icon === 'fit') !== actual);
  }
  if (!actual) {
    stage?.scrollTo({ left: 0, top: 0 });
    // The window may have changed size while the image showed at actual size.
    refreshZoom();
  }
}

// Offer actual size only while the fitted image is smaller than it is.
function refreshZoom(): void {
  if (image === null || zoom === null || isActualSize()) {
    return;
  }
  const offered = offersActualSize({
    natural: { height: image.naturalHeight, width: image.naturalWidth },
    shown: { height: image.clientHeight, width: image.clientWidth },
  });
  zoom.hidden = !offered;
  image.classList.toggle('cursor-zoom-in', offered);
}

function loaded(): void {
  if (image === null) {
    return;
  }
  if (loading !== null) {
    loading.hidden = true;
  }
  if (size !== null && image.naturalWidth > 0) {
    size.textContent = formatDimensions({
      height: image.naturalHeight,
      width: image.naturalWidth,
    });
    size.hidden = false;
  }
  refreshZoom();
}

function failedToLoad(): void {
  if (image !== null) {
    image.hidden = true;
  }
  if (loading !== null) {
    loading.hidden = true;
  }
  if (failed !== null) {
    failed.hidden = false;
  }
}

// A modified or middle click keeps the browser's own behavior, such as a
// new tab.
function isPlainClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

close?.addEventListener('click', (event) => {
  if (!isPlainClick(event)) {
    return;
  }
  event.preventDefault();
  leave();
});

// A same-page link in a Markdown document, such as a contents entry, jumps
// within the page. Followed as usual it would add a history entry, so Close,
// which goes back, would only undo the jump. Every such jump, to a heading,
// to the top, or to nothing, replaces this entry's address instead and keeps
// its state, which holds the close marker. Focus moves to the target, as the
// browser's own jump moves where the next Tab starts.
stage?.addEventListener('click', (event) => {
  const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
  if (!(link instanceof HTMLAnchorElement) || !isPlainClick(event)) {
    return;
  }
  event.preventDefault();
  history.replaceState(history.state, '', link.hash || '#');
  const id = decodeURIComponent(link.hash.slice(1));
  if (id === '' || id.toLowerCase() === 'top') {
    stage.scrollTo({ top: 0 });
    return;
  }
  const target = document.getElementById(id);
  if (target === null) {
    return;
  }
  if (!target.hasAttribute('tabindex')) {
    target.tabIndex = -1;
  }
  target.focus({ preventScroll: true });
  target.scrollIntoView();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.defaultPrevented) {
    leave();
  }
});

zoom?.addEventListener('click', () => {
  showActualSize(!isActualSize());
});

image?.addEventListener('click', () => {
  if (zoom !== null && !zoom.hidden) {
    showActualSize(!isActualSize());
  }
});

// decode() settles whether the image has already loaded or not, and rejects
// when it cannot be shown.
async function settleImage(shown: HTMLImageElement): Promise<void> {
  if (loading !== null) {
    loading.hidden = shown.complete;
  }
  try {
    await shown.decode();
  } catch {
    failedToLoad();
    return;
  }
  loaded();
}

if (image !== null) {
  void settleImage(image);
}

window.addEventListener('resize', refreshZoom);
