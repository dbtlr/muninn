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
