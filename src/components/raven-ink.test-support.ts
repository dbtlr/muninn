// The Tailwind default color scales the old pages used (stone, amber, red)
// and their grey neighbours, the retired ink-* tokens, and a hex color written
// into a class name: none belongs on a page (DESIGN.md, principle 2). It is a
// guard against the old palette coming back, not a list of every scale.
const OFF_PALETTE_CLASS =
  /\b(?:stone|ink|amber|red|gray|slate|zinc|neutral)-\d{2,3}\b|\b(?:bg|text|border|ring|stroke|fill|outline)-\[#[^\]]*\]/gu;

const RAVEN_INK_BODY = /<body class="[^"]*\bbg-raven-paper\b[^"]*\bdark:bg-raven-night\b/u;

// What keeps a server-rendered page off the Raven ink palette: a body
// without the paper ground, and each color class from outside the token set.
// An empty list means the page wears the palette.
export function ravenInkIssues(html: string): string[] {
  const issues = RAVEN_INK_BODY.test(html) ? [] : ['body is not on the Raven ink ground'];
  return [...issues, ...(html.match(OFF_PALETTE_CLASS) ?? [])];
}
