import { describe, expect, it } from 'vite-plus/test';

import { readableMinWidth } from './diagram-size.js';

describe('readableMinWidth', () => {
  it('lets a diagram shrink to three quarters of its own width, and no further', () => {
    expect(readableMinWidth('560px')).toBe('420px');
  });

  it('rounds to whole pixels', () => {
    expect(readableMinWidth('811.5px')).toBe('609px');
  });

  it('leaves a diagram alone when its width is not in pixels', () => {
    expect(readableMinWidth('')).toBeUndefined();
    expect(readableMinWidth('100%')).toBeUndefined();
    expect(readableMinWidth('none')).toBeUndefined();
  });
});
