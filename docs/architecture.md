# How Muninn stores and serves artifacts

Muninn has one TypeScript package and two entry points. Each entry point connects the
same Hono application to its own storage services.

```mermaid
flowchart TD
    A["Agent"] -->|"MCP tools"| H["Hono application"]
    B["Browser"] -->|"Gallery and artifact pages"| H
    H --> S["Artifact service"]
    S --> M["Metadata store"]
    S --> F["Content store"]
    M -->|"Node.js"| SQL["SQLite"]
    M -->|"Worker"| D["D1"]
    F -->|"Node.js"| FS["Files on disk"]
    F -->|"Worker"| R["R2"]
```

The entry point selects the storage services. Node.js uses SQLite and files on disk.
The Worker uses D1 and R2. You cannot switch stores with a configuration setting.

## Why the database and files belong together

A database row describes an artifact. The content store holds the original bytes.
The MCP adapter decodes base64 before it passes a binary file to the service.

On creation, Muninn writes the file before it adds the row. On removal, it deletes the
row first. This order keeps the gallery from listing a file that Muninn has already deleted.
It also explains why a [backup](backups.md) needs both stores from the same point in time.

Artifacts never change after publication. Each revision has a new ID. A collection is
an optional name on each artifact. Removing a document leaves the other members intact.

## What Muninn can rebuild

Muninn stores the HTML it generates from Markdown. Node.js keeps the HTML in SQLite.
The Worker puts it in R2 because a rendering can exceed the size of a D1 row.
Both databases store the positions of [embedded files](rendering.md#embedded-files-with-owner-login).

On the next view, Muninn rebuilds a missing or outdated rendering or list of positions.
The reader's browser draws Mermaid diagrams and highlights code. On Node.js, a separate
queue builds [gallery previews](rendering.md#gallery-previews) after publication.

## Where the code lives

The following paths cover the main request and storage code.

```text
muninn/
|-- migrations/         SQL shared by SQLite and D1
|-- scripts/            Docker helper and Worker bundle check
|-- skills/artifact/    Instructions and templates for agents
`-- src/
    |-- server.ts       Node.js entry point
    |-- worker.ts       Cloudflare Workers entry point
    |-- app.tsx         Hono routes and middleware
    |-- artifacts/      Artifact rules and embedded file references
    |-- auth/           Owner sessions, API keys, and URL signatures
    |-- client/         Browser scripts and styles
    |-- components/     Server-rendered pages
    |-- data/           Database and file adapters
    |-- mcp/            MCP tools
    |-- secrets/        One-time secret storage and transfers
    `-- thumbnails/     Preview queue and browser rendering
```

The [architecture decisions](decisions/README.md) explain the trade-offs.
See [Development](development.md) for local commands and tests.
