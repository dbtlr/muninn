// The smallest share of its own width a rendered diagram may shrink to. Below
// it, labels get too small to read on a phone, so the diagram scrolls in its
// own box instead.
const MIN_DIAGRAM_SCALE = 0.75;

// Mermaid sizes each SVG to the column with a `max-width` of the diagram's own
// width in pixels. Given that value, this returns the `min-width` that stops
// the diagram shrinking past a readable size, or undefined when the width is
// not a pixel length.
export function readableMinWidth(maxWidth: string): string | undefined {
  const match = /^(\d+(?:\.\d+)?)px$/u.exec(maxWidth.trim());
  if (match === null) {
    return undefined;
  }
  return `${String(Math.round(Number(match[1]) * MIN_DIAGRAM_SCALE))}px`;
}
