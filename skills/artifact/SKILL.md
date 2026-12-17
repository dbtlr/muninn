---
name: artifact
description: Publish documents, diagrams, images, and PDFs as persistent links with Muninn MCP. Use this skill to share files, send the owner a one-time secret, or receive a secret through a `sec_` handle.
---

# Share files with Muninn

Use the registered Muninn MCP server to publish files and return their links.
The operator installs this skill and registers the server in the client before use.

For a password, token, key file, or `sec_` handle, follow
[Exchange one-time secrets](references/secrets.md). Never put a secret in an artifact,
a tool argument, or a transcript. A handle is the input to `claim_secret`.

## Find related work

1. Call `list_collections` to find existing groups.
2. Call `list_artifacts` with the known `project` or `collection`. Results list the newest files first.
3. If an existing artifact meets the request, return its `url`.
4. For a revision, use the ID from the requested link if available. Otherwise, match the
   document by title or filename and check its media type. Choose the newest matching version.
   The newest file in the collection might be an image or a different proposal.
5. Call `get_artifact` with that ID and `includeContent: true`.
6. Edit that version and publish the complete result as a new artifact.

Each artifact is immutable. To compare options, publish one artifact per option in the same
collection. Earlier links continue to open earlier versions.

## Choose the metadata

| Field | What to send |
| --- | --- |
| `title` | A short title for the gallery, such as “Q3 migration plan” |
| `project` | The same project name for all work in this repository or initiative |
| `description` | One line that helps the reader identify the file |
| `collection` | An optional name shared by the document, its revisions, and related files |

Choose a collection before publication. You cannot add an existing artifact to one later.

## Choose the format

Use `mediaType` for new calls. The legacy `type` field works only for text.
Each artifact can contain up to 10 MiB after decoding.

- For documents, send UTF-8 text in `content`. Choose `text/markdown` for most documents,
  `text/plain` for raw output, or `text/html` for custom layouts.
- For images and PDFs, send canonical base64 in `contentBase64`. Include a safe `filename`
  with a matching extension. Use `image/png`, `image/jpeg`, `image/gif`, `image/webp`,
  `image/svg+xml`, or `application/pdf`. The bytes must match the format.
- For a large HTML page, [publish from a file](references/large-pages.md) to keep the
  document out of the tool call.

Never read binary files as text. Encode the original bytes. If necessary, resize or compress
large images first. JSON and base64 count toward the 16 MiB HTTP request limit.

## Write a document

Read the relevant template. Replace all `{{TOKEN}}` placeholders and remove unused sections.
For a timeline, replace the sample date and durations. Remove the timeline if it adds no detail.
If no template fits, use plain Markdown.

| Template | Purpose |
| --- | --- |
| [Phased plan](templates/phased-plan.md) | Tasks, acceptance criteria, and a timeline |
| [Design decision](templates/design-doc.md) | Options, trade-offs, and consequences |
| [Status report](templates/status-report.md) | Progress, blockers, and next steps |
| [Diagram](templates/diagram-doc.md) | A flow or interaction with a short explanation |

Use a language tag for each code block. Muninn highlights supported languages and renders
`mermaid` diagrams in the browser. Two or more Markdown headings produce a table of contents.

HTML runs in a sandbox. Scripts, new windows, and dialogs work. Storage, cookies, form
submissions, and module scripts from Muninn do not. Check any third-party code before use.

## Include a file

Publish the file first. Use the exact `url` from `add_artifact`. Give the document and
file the same collection. Link to PDFs because the HTML sandbox blocks embedded PDFs.

```md
![Trail map](https://muninn.example.com/a/Abc123DEfg)
```

```html
<img src="https://muninn.example.com/a/Abc123DEfg" alt="Trail map">
```

For HTML images, put the URL in `src` or `srcset` without a query. With login on,
Muninn signs these URLs. It cannot sign URLs built by scripts or CSS.

To replace an image, publish a new image. Then publish a new document with the new URL.
Deleting an image breaks every document that uses it. Deleting a document leaves its images intact.

## Return the link

Call `add_artifact` with the metadata and content. Return the resolved `url` from the result.
Add and list results contain metadata only. To retrieve a file, set `includeContent: true`
on `get_artifact`. The result contains `content` for text or `contentBase64` for a binary file.
