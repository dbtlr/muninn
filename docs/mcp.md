# MCP tool reference

Muninn accepts streamable HTTP requests at `/mcp`. Each POST has its own MCP server instance.
The server returns JSON. With owner login, each request needs an
[API key](connect.md#server-with-owner-login).

## Artifact tools

| Tool | Input | Result |
| --- | --- | --- |
| `add_artifact` | [Artifact fields](#artifact-fields) | Metadata and a new URL |
| `list_artifacts` | Optional `project` and `collection` | Matching metadata and URLs, newest first |
| `list_collections` | None | Distinct collection names in alphabetical order |
| `get_artifact` | `id` and optional `includeContent` | Metadata and URL, plus content if requested |
| `remove_artifact` | `id` | The ID and `existed`, which is false if the artifact was already absent |

The project filter matches the exact name. The collection filter ignores case for ASCII letters.
Collection names keep their stored spelling in results.

Artifact metadata includes `id`, `createdAt`, `title`, `description`, `project`, and `mediaType`.
The result also includes `url`, plus `filename` and `collection` when present.
Text results include the legacy `type`. Only `get_artifact` with `includeContent: true` returns
file contents.

There is no update tool. [Publish a new artifact](publish.md#publish-a-revision) for each revision.

## Artifact fields

The `add_artifact` tool requires a nonblank `title`, `description`, and `project`.
The optional `collection` must also be nonblank if present.
The `mediaType` determines which content field to send.

| Media type | Content field | File extensions |
| --- | --- | --- |
| `text/markdown` | `content` | `.md`, `.markdown` |
| `text/html` | `content` | `.html`, `.htm` |
| `text/plain` | `content` | `.txt` |
| `image/png` | `contentBase64` | `.png` |
| `image/jpeg` | `contentBase64` | `.jpg`, `.jpeg` |
| `image/gif` | `contentBase64` | `.gif` |
| `image/webp` | `contentBase64` | `.webp` |
| `image/svg+xml` | `contentBase64` | `.svg` |
| `application/pdf` | `contentBase64` | `.pdf` |

- Text uses UTF-8. Older clients can send `type` with `md`, `html`, or `txt` in place of `mediaType`.
  If present together, both fields must identify the same format.
- Binary files require a `filename` and nonempty, canonical base64. Muninn checks the file signature.
- A filename must be a single name with the correct extension. It cannot contain path separators,
  control characters, or leading or trailing spaces.
- The file limit is 10 MiB after decoding. The HTTP request limit is 16 MiB, including JSON and
  base64. A larger request can fail before the tool runs.

## One-time secret tools

| Tool | Input | Result |
| --- | --- | --- |
| `create_secret_upload` | `label`, optional `filename` and `ttlSeconds` | `uploadUrl` and `expiresAt` for the upload |
| `claim_secret` | `handle` | `downloadUrl` and `expiresAt` for the claim |
| `secret_status` | `ref` containing an ID, view link, or handle | `pending`, `read`, `expired`, or `unknown` in `status` |

These tools never accept or return secret contents. See [Exchange one-time secrets](secrets.md)
for the two transfer methods and their time limits.

[All guides](README.md)
