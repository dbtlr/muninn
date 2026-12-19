# How Muninn stores and serves artifacts

Node.js and Cloudflare Workers share one application. Keep artifact behavior consistent
across runtimes. Put platform differences in entry points and adapters.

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

Node.js uses SQLite and files on disk. The Worker uses D1 and R2.
Both run the same storage contract tests. The [Worker bundle check](development.md#run-the-checks)
catches Node-only imports that runtime stubs can hide.

## Why the database and files belong together

A database row describes an immutable file. A collection groups independent files.
Removing a document leaves its images and other revisions intact.

Write the file before adding the row. Remove the row before deleting the file.
If the database write has an unknown outcome, keep the file. An orphan stays invisible.
A row without its file gives the reader a broken link. The [service tests](../src/artifacts/service.test.ts)
check this order. A [backup](backups.md) needs both stores from the same point in time.

## What Muninn can rebuild

The original bytes are authoritative. Muninn can rebuild rendered Markdown,
[embedded file positions](rendering.md#embedded-files-with-owner-login), and gallery previews.
Both runtimes queue previews after publication. Node.js checks for missing and [outdated](rendering.md#refresh-previews-after-a-look-change) previews at startup.
The [Worker](cloudflare.md#check-gallery-previews) checks on a schedule.
A failed preview must leave the artifact available.

## Access and transfers

On a trusted network, Node.js runs without login when `MUNINN_OWNER_PASSWORD` is unset.
The Worker always requires it. Invalid or obsolete password settings must never silently
disable login.

With login enabled, previews and embeds need temporary reads without an owner session.
Limit each [signed link](../SECURITY.md#signed-artifact-links) to one artifact.
A signed page can contain separate signed links for its embeds.

The [viewer](rendering.md#the-viewer) at `/view/:id` is an owner page.
Keep it outside `/a/`. With owner login, only artifact responses under `/a/` may appear
in frames, because HTML artifacts and the viewer frame them. The viewer loads an image,
PDF, or HTML artifact from its `/a/:id` link. It shows Markdown and text from the same
rendering that `/a/:id` shows, and that rendering runs no artifact script. Neither way gives
access that the link does not give. The viewer's HTML frame repeats the response's sandbox.
Its PDF frame has no sandbox, because browsers do not show a PDF in a sandboxed frame.

[One-time secrets](../SECURITY.md#one-time-secrets) travel separately from artifacts.
MCP coordinates transfers. The contents travel outside MCP. Protect handles like full view links.
Only an explicit read consumes the secret. Opening the page must leave it available.

## Preview isolation

Interactive HTML runs in an isolated browser origin. An unattended [preview](rendering.md#gallery-previews)
must never give artifact code access to owner credentials or unrelated services on the host.
Node.js disables page scripts at browser launch. Only diagram text goes to the separate
Mermaid renderer. Its [network isolation](../src/thumbnails/mermaid-renderer.test.ts)
must hold even if the rendering library runs untrusted code.

On the Worker, sandboxed frames can run scripts before Browser Rendering disables them.
The browser receives only signed read links. Its network controls restrict connections
by hostname, so the [Worker needs its own hostname](cloudflare.md).

## Where the code lives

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

See the [product principles](principles.md) and [development guide](development.md).
