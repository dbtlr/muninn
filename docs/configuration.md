# Configuration reference

The default Docker helper reads `.env`. With [Docker Compose](docker.md#use-docker-compose),
the service definition controls which settings reach the container.
The Node.js development server reads `.env.development`.
The built Node.js start script reads `.env` with direct Node.js defaults.
Existing environment variables take precedence over file values.

The [Docker example](../.env.example) and [development example](../.env.development.example)
show optional overrides. Old `ARTIFACTS_*` names stop startup.

## Shared settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `MUNINN_PORT` | Docker `4242`, direct Node.js `4243` | Listening port. The Docker helper uses the same host and container port. |
| `MUNINN_PUBLIC_BASE_URL` | `http://localhost:<port>` on Node.js | Base for artifact and secret links. An explicit value stays fixed when the port changes. |
| `MUNINN_OWNER_PASSWORD` | Unset on Node.js | Enables [owner login](owner-login.md). A blank password or fewer than 16 characters stops startup. |
| `MUNINN_CLIENT_ADDRESS_HEADER` | Unset on Node.js | With login enabled, the trusted proxy header for per-client login limits. |

The base URL must be an absolute HTTP or HTTPS URL without credentials, a query, or a fragment.
Its origin also affects form submissions. HTTPS enables the `Secure` flag on the session cookie.

## Docker storage

These defaults apply without Compose. Each setting takes a unique volume name or an
absolute path to an existing directory on the host.
The helper rejects commas. The container user `node` (UID 1000) needs write access to each bind mount.
The helper checks access before it replaces a container.

| Variable | Default volume | Container path |
| --- | --- | --- |
| `MUNINN_FILES_MOUNT` | `artifacts-files` | `/app/data/files` |
| `MUNINN_DATABASE_MOUNT` | `artifacts-database` | `/app/data/database` |
| `MUNINN_THUMBS_MOUNT` | `artifacts-thumbs` | `/app/data/thumbs` |

The first two volumes form [one backup set](backups.md). Muninn can rebuild the third.

## Direct Node.js storage and previews

These settings refer to paths on the machine that runs Node.js. They do not select Docker volumes.

| Variable | Default |
| --- | --- |
| `MUNINN_FILES_DIR` | `data/development/files` |
| `MUNINN_DATABASE_PATH` | `data/development/database/artifacts.db` |
| `MUNINN_THUMBS_DIR` | `data/development/thumbs` |
| `MUNINN_CHROMIUM_PATH` | Automatic search for Chromium or Chrome on Linux and macOS, including Chromium Headless Shell on Linux |

The default layout keeps the database and files separate from generated previews.

```text
data/development/
|-- database/
|   `-- artifacts.db    SQLite metadata, sessions, and encrypted secrets
|-- files/              Original artifact contents
`-- thumbs/             Generated JPEG previews
```

## Cloudflare Workers

The [Worker](cloudflare.md) requires both `MUNINN_OWNER_PASSWORD` and `MUNINN_PUBLIC_BASE_URL`.
Cloudflare supplies the port and client address. The Worker ignores `MUNINN_CLIENT_ADDRESS_HEADER`.
It uses the bindings in [wrangler.jsonc](../wrangler.jsonc) instead of local storage paths.

[All guides](README.md)
