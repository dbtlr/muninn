import { describe, expect, it } from 'vite-plus/test';

import {
  closeAction,
  formatDimensions,
  offersActualSize,
  rememberedCloseGoesBack,
  withCloseGoesBack,
} from './viewer-controls.js';

const ORIGIN = 'https://muninn.example';
const PROJECT_BOARD = '/p/oakdale';

describe('closeAction', () => {
  it('goes back when the viewer was opened from the home gallery', () => {
    expect(
      closeAction({
        fallbackHref: PROJECT_BOARD,
        historyLength: 3,
        origin: ORIGIN,
        referrer: `${ORIGIN}/?kind=png`,
      }),
    ).toEqual({ kind: 'back' });
  });

  it('goes back when the viewer was opened from a project gallery', () => {
    expect(
      closeAction({
        fallbackHref: PROJECT_BOARD,
        historyLength: 2,
        origin: ORIGIN,
        referrer: `${ORIGIN}/p/another%20project`,
      }),
    ).toEqual({ kind: 'back' });
  });

  it('opens the project board when there is no referrer', () => {
    expect(
      closeAction({ fallbackHref: PROJECT_BOARD, historyLength: 1, origin: ORIGIN, referrer: '' }),
    ).toEqual({ href: PROJECT_BOARD, kind: 'navigate' });
  });

  it('opens the project board when the referrer is another site', () => {
    expect(
      closeAction({
        fallbackHref: PROJECT_BOARD,
        historyLength: 4,
        origin: ORIGIN,
        referrer: 'https://elsewhere.example/',
      }),
    ).toEqual({ href: PROJECT_BOARD, kind: 'navigate' });
  });

  it('opens the project board when the referrer is a page of Muninn that is not a gallery', () => {
    expect(
      closeAction({
        fallbackHref: PROJECT_BOARD,
        historyLength: 4,
        origin: ORIGIN,
        referrer: `${ORIGIN}/view/abc123`,
      }),
    ).toEqual({ href: PROJECT_BOARD, kind: 'navigate' });
  });

  it('opens the project board when a gallery referrer left no page to go back to', () => {
    expect(
      closeAction({
        fallbackHref: PROJECT_BOARD,
        historyLength: 1,
        origin: ORIGIN,
        referrer: `${ORIGIN}/`,
      }),
    ).toEqual({ href: PROJECT_BOARD, kind: 'navigate' });
  });
});

describe('offersActualSize', () => {
  it('offers actual size when the image is shown smaller than it is', () => {
    expect(
      offersActualSize({
        natural: { height: 1000, width: 1600 },
        shown: { height: 625, width: 1000 },
      }),
    ).toBe(true);
  });

  it('does not offer it when the image already shows at full size', () => {
    expect(
      offersActualSize({
        natural: { height: 300, width: 400 },
        shown: { height: 300, width: 400 },
      }),
    ).toBe(false);
  });

  it('ignores a one-pixel rounding difference', () => {
    expect(
      offersActualSize({
        natural: { height: 301, width: 400 },
        shown: { height: 300, width: 400 },
      }),
    ).toBe(false);
  });

  it('does not offer it for an image with no intrinsic size', () => {
    expect(
      offersActualSize({ natural: { height: 0, width: 0 }, shown: { height: 400, width: 400 } }),
    ).toBe(false);
  });
});

describe('formatDimensions', () => {
  it('writes width by height with a multiplication sign', () => {
    expect(formatDimensions({ height: 1000, width: 1600 })).toBe('1600 × 1000');
  });
});

// The close decision is made once, when the viewer first loads, and kept in
// its history entry: history.length later counts entries after it too.
describe('the remembered close decision', () => {
  it('reads a decision kept in the history entry', () => {
    expect(rememberedCloseGoesBack(withCloseGoesBack(null, true))).toBe(true);
    expect(rememberedCloseGoesBack(withCloseGoesBack(null, false))).toBe(false);
  });

  it('has none for an entry that never stored one', () => {
    expect(rememberedCloseGoesBack(null)).toBeUndefined();
    expect(rememberedCloseGoesBack({ scroll: 12 })).toBeUndefined();
    expect(rememberedCloseGoesBack('not an object')).toBeUndefined();
  });

  it('keeps whatever else the entry holds', () => {
    expect(withCloseGoesBack({ scroll: 12 }, true)).toEqual(
      expect.objectContaining({ scroll: 12 }),
    );
  });
});
