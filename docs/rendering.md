# How Muninn displays artifacts

Each artifact has a page at `/a/:id`. The page you open and the preview in the gallery
can look different. For example, an interactive chart can work in the browser while its
preview shows only the chart title.

## Markdown and plain text

Muninn converts Markdown to HTML when you publish it. It escapes raw HTML.
Your browser highlights code and draws Mermaid diagrams. Give each fenced code block
a language such as `sh` or `ts`. Use `mermaid` for a diagram. A diagram label accepts
`<br>` and the tags for bold, italic, underline, strikethrough, subscript, and superscript.
Mermaid can draw a link in a label as an http, https, or mailto link. Other HTML in a label
shows as text.

Muninn displays plain text with its original spacing and line breaks.

Both kinds use the gallery's colors, with serif body text. A Markdown page with two or
more headings shows its contents beside the text on a screen 900px or wider. On a
narrower screen, the contents fold under "On this page" above the text. Wide code blocks,
tables, and diagrams scroll in their own box. A diagram stops shrinking at three quarters
of its own width, so its labels stay readable on a phone.

## HTML

An HTML artifact runs in a browser sandbox. Its scripts can run, but the browser gives
the page a separate, opaque origin. Its requests can carry `Origin: null`.

| Feature | Behavior in an HTML artifact |
| --- | --- |
| Scripts and dialogs | Classic scripts, `alert()`, `confirm()`, and `prompt()` work. |
| New windows | `target="_blank"` and `window.open()` open a page outside the original sandbox. Each HTML artifact gets its own sandbox. |
| Storage and forms | Scripts cannot use cookies, local storage, session storage, or IndexedDB. Forms cannot submit. |
| External assets | Images, stylesheets, and classic scripts can load by URL. A module or `crossorigin` request needs a host that permits cross-origin access. |
| Muninn routes | Scripts cannot read other Muninn responses. Requests from the sandbox cannot use `/mcp`. |
| Nested frames | Frames inherit the sandbox. A framed Markdown page lacks syntax highlighting and Mermaid diagrams. |

A script can still send data to another site. Review third-party code before you publish it.
See [how scripts can expose signed links](../SECURITY.md#signed-artifact-links).

## Images and PDFs

Muninn serves these files inline with their media type and filename. It supports cache
revalidation and disables content sniffing. SVG files have an additional content security policy.
A PDF cannot display inside a sandboxed frame, `embed`, or `object`.
[Link to the PDF](publish.md#include-an-image-or-pdf) so the reader can open it directly.

## The viewer

Every gallery card opens the viewer at `/view/:id`. The viewer keeps the artifact inside
Muninn. A thin bar above the artifact shows where it belongs and how to leave.
Images are PNG, JPEG, GIF, WebP, and SVG files.

```text
[icon] / project / title        kind  size  date   [actual size] [original] [download] | [close]
```

- The icon goes to the full gallery. The project name goes to that project's gallery.
- Close and Esc go back to the gallery page that opened the viewer. This keeps the
  scroll position and the kind filter. After any other arrival, they go to the project's gallery.
- Open original goes to `/a/:id`. That link still identifies the draft.
- Download saves the file from `/a/:id/download`. Every kind can be downloaded.
  An artifact without a filename is saved as its id and kind, such as `abc123.txt`.
- The image fits the window. Actual size shows it at its own size and lets the page scroll.
  This toggle appears only when the fitted image is smaller than the file.
- A PDF or HTML artifact fills the window as a white sheet in a frame of `/a/:id`.
  The bar shows its kind and date, with no actual size and no dimensions.
- A Markdown or text artifact shows below the bar as the same page as `/a/:id`, with
  no frame. Its links work as they do at its own link. With owner login, its embeds are
  signed as they are at its own link. `/a/:id` shows no bar, because a signed reader or
  the preview renderer may have no session.

The frame shows the same response as `/a/:id`. An HTML artifact keeps its sandbox, and
the frame applies the same sandbox again. With owner login, its embeds are signed as
they are at its own link. A PDF frame has no sandbox, because browsers do not show a PDF
in a sandboxed frame.

Links in an HTML artifact do nothing in the viewer. A followed link would load without
your session and leave the bar naming the wrong draft. Use Open original to follow links.

The viewer's script adds Esc, the history-aware close, the actual-size toggle, and the
image's size. Without the script, every action is still a link. When focus is inside a
PDF or HTML frame, Esc goes to that frame. Use Close in the bar instead.

## Embedded files with owner login

A sandboxed page cannot rely on your session cookie to load images. When you publish a page,
Muninn records up to 1,000 references to local artifacts. Each view gets signed URLs for
those references. A signed URL reads one artifact for 10 to 15 minutes.

- A URL must start with `/a/` or the configured public base URL followed by `/a/`.
  It can include a fragment. A query string prevents signing.
- Muninn checks `src`, `srcset`, `poster`, and `href` on `img`, `source`, `iframe`, `video`,
  `audio`, and `link` elements. This includes images in the rendered Markdown.
- Scripts that build URLs and CSS `url()` references receive no signature.
  Ordinary links at the artifact's own link still open through the reader's session.
  In the viewer, links in an HTML artifact do nothing. Links in Markdown work as they do
  at its own link.

Views in the same five-minute interval reuse signed URLs. A page opened with a signed
URL also gets signed links for its embedded files.
[Scripts in the page can read these links](../SECURITY.md#signed-artifact-links).

## Gallery previews

The gallery shows a placeholder until the preview JPEG is ready. Refresh the gallery
to see a new preview. PDFs keep their placeholder.

On Node.js, the server queues missing and outdated previews at startup. If Chromium is missing,
the server logs a notice and still serves artifacts. The diagram shows the Node.js renderer.

```mermaid
flowchart TD
    A["Artifact page with scripts off"] --> B{"Markdown with diagrams?"}
    B -->|No| E["Capture a JPEG"]
    B -->|Yes| C["Send diagram text to a separate offline browser"]
    C --> D["Place the rendered diagrams on the page"]
    D --> E
    E --> F["Show the preview in the gallery"]
```

The first browser loads only permitted resources from Muninn. It maps public artifact URLs
back to the local server. It blocks `/mcp` and external resources. The capture has a 15-second
deadline. The [separate browser](architecture.md#preview-isolation) runs only
the Mermaid bundle. It has no network access.

The [Cloudflare Worker](cloudflare.md#check-gallery-previews) queues new uploads and
scans for missing and outdated previews every 10 minutes, except during a
[daily browser quota pause](cloudflare.md#check-gallery-previews). Browser Rendering captures each page
without running the separate Mermaid renderer. Markdown previews show diagram source.

### Refresh previews after a look change

Each preview kind has a look version in [look.ts](../src/thumbnails/look.ts).
The kinds are images, HTML, Markdown, and plain text. Each stored preview records
the look version that drew it. A preview without a record counts as version 1.

Preview catch-up queues missing previews. It also queues each preview whose recorded
version differs from the current version for its kind. A rolled-back version therefore
redraws previews in the older look too. Node.js runs catch-up at startup.
The Worker runs it in the scheduled scan.

To refresh one kind, increase its version in the change that alters its look.
To refresh every preview, increase every version. You do not need to republish files.
On the Worker, each redrawn preview counts toward Browser Rendering usage.

The old preview stays in the gallery until its replacement is stored.
If the new render fails, the old preview stays. On the Worker, the usual
[wait after a failure](cloudflare.md#check-gallery-previews) applies.

Node.js writes the version to `<id>.look` beside `<id>.jpg` in the preview directory.
It writes the JPEG first. If the server stops between the two writes, the previous record stays,
or a first preview has no record. Catch-up then redraws the preview once, unless the version matches.
The Worker stores the version as the `look` custom metadata of the `thumbs/<id>.jpg` object.
Removing an artifact removes its version record with its preview.
