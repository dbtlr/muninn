// HTML artifacts run their scripts in an opaque origin: without
// allow-same-origin they cannot read the app's cookies, storage, or
// responses, and without allow-forms they cannot submit forms to it. Their
// requests carry `Origin: null`, which /mcp refuses (see the /mcp route).
// They may open new windows, which load as ordinary pages outside the
// sandbox, and show alert, confirm, and prompt dialogs.
//
// The flags are kept once here because two places apply them: the response
// header on /a/:id, and the viewer's frame around that response, which sets
// the same sandbox so the frame grants nothing the header does not.
export const HTML_SANDBOX_FLAGS =
  'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-modals';

export const HTML_ARTIFACT_CSP = `sandbox ${HTML_SANDBOX_FLAGS}`;

// The query flag on /a/:id that asks for an HTML page as the viewer frames it.
export const VIEWER_FRAME_QUERY = 'viewer';

// Stops every link click, middle clicks included, before the page's own
// handlers see it. A link followed inside the viewer's frame would load
// without the owner's session, leave the bar naming another draft, and trap
// Close in the frame's history.
// Open original shows the page with working links.
const LINK_GUARD =
  "<script>['click','auxclick'].forEach(function(n){addEventListener(n,function(e){var t=e.target;" +
  "if(t instanceof Element&&t.closest('a[href],area[href]'))e.preventDefault()},true)})</script>";

// The doctype, after any whitespace and comments before it. Each comment
// matches one way only, so a page with no doctype fails in linear time.
const DOCTYPE = /^(?:\s|<!--(?:(?!-->)[\s\S])*-->)*<!doctype[^>]*>/iu;

// The page with LINK_GUARD first, so it runs before any script of the page.
// It goes after the doctype, and after any comments before it, because markup
// before the doctype switches the page to quirks mode.
export function withLinksDisabled(html: string): string {
  const doctype = DOCTYPE.exec(html)?.[0] ?? '';
  return `${doctype}${LINK_GUARD}${html.slice(doctype.length)}`;
}
