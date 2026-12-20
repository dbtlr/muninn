# Muninn design

This page is the design contract for Muninn's pages. Read it before you design,
build, or review a page. The tokens live in the `@theme` block of
[`src/client/styles.css`](src/client/styles.css). The components live in
[`src/components/`](src/components/).

Muninn is one owner's gallery of the files their agents publish. The owner comes back to
find a draft and to recognize it at a glance. The interface stays quiet so the artifacts
carry the color.

## Principles

1. **The artifacts carry the color.** The pages use paper, ink, and one violet. Thumbnails,
   documents, and images are the only loud parts of a page.
2. **One site, one palette.** Every page uses the Raven ink tokens. Do not use Tailwind's
   default color scales, and do not put a hex value in a class name.
3. **Paper is square. The frame is round.** Pages, sheets, form fields, and solid buttons
   have square corners, like cut paper. Thumbnails, code blocks, and icon buttons sit on
   the frame tone and have a 6px radius (`rounded-md`).
4. **Amber means sensitive.** Use amber only where a value that exists once or must not
   leak is on screen: a new API key, a secret handle, or a revealed secret. A sealed
   secret shows nothing secret, so it stays neutral until it is revealed. Do not use amber
   for decoration, focus, or warnings about other things.
5. **Every page works without script, except a secret view.** Links, forms, and
   `<details>` elements carry the navigation. A script can add convenience, such as a Copy
   button. The one exception is the one-time secret view: its key is in the link's
   fragment, which only the page script can read, so revealing needs script. The page says
   so in a `<noscript>` notice.
6. **The system chooses the scheme.** Each page has a light and a dark scheme, selected by
   `prefers-color-scheme`. Both schemes get the same care.

## Color

Each role has a light token and a dark token. Write both on the element, for example
`text-raven-meta dark:text-raven-night-meta`.

| Role | Light | Dark | Use |
| --- | --- | --- | --- |
| Ground | `raven-paper` `#FCFAF5` | `raven-night` `#171521` | The page background |
| Heading | `raven-ink` `#222039` | `raven-title` `#F6F3FF` | Titles, strong text, the hover fill of a solid button |
| Body | `raven-body` `#464159` | `raven-night-body` `#D2CFE0` | Running text, labels |
| Metadata | `raven-meta` `#676078` | `raven-night-meta` `#AAA4BD` | Dates, counts, fine print, idle icons |
| Rule | `raven-rule` `#DFDCE7` | `raven-night-rule` `#373245` | Dividers, table rows, frame edges |
| Frame | `raven-frame` `#EBE8F1` | `raven-night-frame` `#262237` | Thumbnail wells, inline code, hover fills, the fold of a sheet |
| Stage | `raven-frame` | `raven-night-stage` `#100E18` | The viewer's stage and code blocks after dark |
| Well | `white` | `raven-night-stage` | Fields, segmented choices, sheets, and code blocks on the page |
| Menu | `white` | `raven-night-frame` | A menu that floats over the page |
| Field edge | `raven-field` `#8F88A0` | `raven-night-field` `#7A7390` | The border of a field or a segmented choice |
| Link and action | `raven-link` `#493488` | `raven-violet` `#C5ACFF` | Links, the current filter, solid buttons, focus |
| Error | `raven-error` `#B42318` | `raven-night-error` `#FF9B8F` | Error messages and destructive text actions |
| Sensitive | `raven-amber` `#B45309` | `raven-night-amber` `#D4A054` | Edges and icons of sensitive content |

The page ground is never pure white or pure black. Pure white appears only as the well
and the menu by day, because fields and code need the brightest surface. A value inside
a sheet, such as a secret handle, sits in a frame-tone box, so it stands apart from the
white sheet.

Only a floating menu casts a shadow: Tailwind's `shadow-lg`, in black at 50% after dark.

### Contrast

Text meets WCAG 2.x AA: 4.5∶1 for body text and 3∶1 for text of 18.66px bold or
24px and larger. Field edges, icons, and the focus ring meet 3∶1 against what they
sit on. Check each new pair before you add a token.

| Pair | Light | Dark |
| --- | ---: | ---: |
| Link on ground | 9.5 | 9.2 |
| Metadata on ground | 5.7 | 7.5 |
| Metadata on frame | 4.9 | 6.4 |
| Error on ground | 6.3 | 8.9 |
| Field edge on well | 3.4 | 4.3 |
| Sensitive on ground | 4.8 | 7.7 |
| Solid button text on link | 9.9 | 9.2 |

The divider color is too faint for a field edge (1.3∶1). Use the field edge token for
any boundary that tells a person where to click or type.

## Type

Muninn loads no web fonts.

- **Interface:** Tailwind's system sans stack (`font-sans`).
- **Reading:** `font-reading`, a stack of book faces that the systems already have. Only
  Markdown and text bodies use it.
- **Code and identifiers:** `font-mono`, for code, secret handles, keys, and kind chips.
- **Wordmark:** Barlow Condensed Bold, drawn as an SVG path in `Brand`. Do not set other
  text in it.

| Use | Size | Weight |
| --- | --- | --- |
| Card metadata, viewer metadata | 13px | 400 |
| Labels, fine print, table text, text actions, segmented choices | 14px (`text-sm`) | 400 |
| API key names below `sm` | 14px (`text-sm`) | 600 |
| Card descriptions, header navigation | 15px | 400 |
| Interface body, field text, sheet titles | 16px | 400, titles 600 |
| Solid buttons | 16px | 600 |
| Card titles | 17px | 600 |
| Page titles | 20px | 600 |
| Empty-state and not-found titles | 22px | 600 |
| Reading titles | 27px, 34px from 900px | 600 |

- Use sentence case. Do not set labels in capitals.
- Use `tabular-nums` for counts that sit in a row.
- Use 600 for titles and 650 for headings inside a document. Do not use bold (700)
  outside the wordmark.

## Layout

`Layout` chooses the ground and the outer frame of each page.

| Variant | Frame | Pages |
| --- | --- | --- |
| `gallery` | `max-w-6xl`, side padding 20–40px | Home and project galleries |
| `viewer` | The full window, no padding | The in-app viewer |
| `document` | None; the reading page sets its own measure | A Markdown or text artifact at `/a/:id` |
| `column` | `max-w-3xl`, 16px sides, 40px top and bottom | Login, API keys, secrets, not found |

- A form or a secret sits in a 384px column (`max-w-sm`), centered, 64px below the top.
- The API keys page uses the full `column` width, because it holds a table.
- The reading column holds about 75 characters a line (`40rem`).

### Breakpoints

| Name | Width | Effect |
| --- | --- | --- |
| `sm` | 640px | The gallery has two columns, API keys use a table, and larger targets become 36px |
| `gallery-row` | 881px | The gallery header becomes one row |
| `reading-wide` | 900px | The contents move into a side column; reading type grows |
| `lg` | 1024px | Three gallery columns |

Plain CSS in `styles.css` repeats `reading-wide` as `56.25rem`. Change both together.

### Targets

Every button, field, choice, and text action is at least a 36px target, and 42px on
phones. That includes text actions in a table, such as Revoke, and a single link under a
form, such as "Create another". The same minimum heights apply to project links on
gallery cards, in reading headers, and in the project menu, including "All projects".
The full `Brand` mark is a link of 30px on phones and 34px from `sm`, as in the gallery
header. The icon-only `Brand` link in the viewer has the standard 42px and 36px target.

## Components

Use the existing component before you write new markup. When a design differs slightly,
add an option to that component.

- **`Brand`:** the Muninn mark, in one of three forms. Assistive technology reads each form
  as "Muninn".
  - The app icon beside the wordmark. Use `element="a"` on the owner's pages, to link home.
    Use `element="p"` on a page that a reader without a session can open, such as a secret
    link or not found.
  - The app icon alone, at 24px, with `element="a"` and `iconOnly`. It is the viewer's first
    breadcrumb, and the viewer sizes its target.
  - The wordmark alone, 30px high, with `element="h1"`. It is the login page's heading and
    sits under the page's illustration, which takes the icon's place.
- **`IndexHeader`:** the gallery's header. The current filter is violet and underlined.
  Account actions sit after a divider.
- **Gallery card:** a 16∶10 thumbnail in a frame well at 86% opacity, which comes to full
  strength on hover. The title underlines on hover.
- **Viewer bar:** breadcrumbs and icon actions. Icon buttons are 16px line icons in a
  36px target with a frame-colored hover.
- **Reading document:** serif body, sans headings, and a contents rail from 900px.
- **Form controls** (`src/components/controls.ts`):
  - A field is square, on the well, with a field edge.
  - A solid button is square and filled with the link color. Its text is white by day
    and `raven-night` after dark. On hover, the fill turns to the heading color.
  - A text action is a link-colored underlined word. A destructive text action uses the
    error color and underlines on hover. A corner text action puts its word at the bottom
    right of a square target, 2px above the baseline of the label beside it, as the
    secret form's Show toggle does.
  - A segmented choice is a row of radio labels inside one field edge. The checked choice
    fills with the link color.
  - An error message uses the error color, `text-sm`, and `role="alert"`.
- **Sheet:** the page at the center of each secret view. A sheet that holds a secret sits
  on the well with a rule edge and a folded top-right corner in the frame tone.
  - A sheet that shows a handle or a revealed value has a 3px amber top edge and an amber
    fold. The value sits in a frame-tone box with a 6px radius. A new API key sits in the
    same value box inside its amber notice.
  - A sealed sheet has a rule edge and a frame-tone fold.
  - A sheet for a secret that is gone has a dashed field edge and no fold.
- **Table:** `text-sm`, with metadata-colored headers in weight 400 and a rule above each
  row. Columns have a 12px gap. Names wrap anywhere, a timestamp wraps only between its
  date and its time, and figures are tabular.
  - Below `sm`, stack each API key's details so both timestamps and Revoke fit on screen.
    Align Revoke with the first line of the name. Put Created and Last used on separate
    lines with metadata-colored labels. Use the heading color for the name and calendar
    date, and the body color for the time or Never. Show the full UTC timestamp with
    a short month name, as in `Nov 24, 2026 09:12:36 UTC`.

## Interaction

- **Focus:** every interactive element shows a 2px outline in the link color, offset
  2px. The ring follows the element's corners. Links and frame controls use `focusRing`
  from `controls.ts`, which rounds them to 4px. Square paper controls, such as fields and
  solid buttons, keep a square ring. Markup that the app does not class, such as rendered
  Markdown, gets the 4px ring from `styles.css`.
- **Hover:** change color, fill, or underline. Do not move or resize anything.
- **Motion:** only the thumbnail's opacity changes over time. Do not add entrance or
  decorative motion.
- **Disabled and busy:** a busy button shows a wait cursor at 60% opacity.

## Writing in the interface

- Name a control by what it does: "Seal secret", "Reveal once", "Copy handle".
- Keep one name for an action through the whole flow.
- Say what happened and what to do next in an error: "Incorrect password." or "Ask the
  sender for a new link."
- Do not apologize, and do not add text that only decorates.

## Check a page

1. Look at the page in both schemes at 390, 720, and 1152px wide.
   On the API keys page, also check both schemes at 320px. Keep Revoke and both
   timestamps in view without horizontal scrolling.
2. Move through it with the keyboard. Each control must show the focus ring.
3. Turn off JavaScript and do the page's main task. On a secret view, check that the
   `<noscript>` notice explains why Reveal needs script.
4. Check each new color pair against the contrast table.
