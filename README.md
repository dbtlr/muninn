# ![Muninn — A link for every draft.](docs/muninn-banner.svg)

[![CI](https://github.com/dbtlr/muninn/actions/workflows/verify.yml/badge.svg)](https://github.com/dbtlr/muninn/actions/workflows/verify.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Muninn is a self-hosted gallery for the files your AI agents create.**

Your agent sends you a link to a homepage sketch. Three drafts later, you want
[the one with the water tower](https://dbtlr.com/projects/muninn/). The original link
still opens that sketch.

Your agent publishes files through the Model Context Protocol (MCP).
Muninn saves each draft as a separate **artifact** with its own link.
Filter the gallery by project to see the drafts together.

Muninn accepts Markdown, HTML, plain text, images, and PDFs up to 10 MiB each.
For a password or token, use a [one-time secret](docs/secrets.md).

> [!WARNING]
> Muninn is unversioned pre-alpha software. Settings, storage, tools, and links can change
> without a migration path.
>
> The default Docker setup listens on loopback without a login. Anyone who can reach the
> server can read, add, and delete artifacts. Before you allow remote access, read the
> [security policy](SECURITY.md).

## Start Muninn with Docker

You need Git, Node.js 26 or later, pnpm 11, and a running Docker daemon.

Clone the repository. If you already have a checkout, open its root directory instead.

```sh
git clone https://github.com/dbtlr/muninn.git
cd muninn
```

If you need pnpm, [set it up from this checkout](docs/development.md#install-dependencies).
Install the dependencies. Check Docker before you start the server.

```sh
pnpm install --frozen-lockfile
pnpm docker:check
pnpm docker:start
```

Open the [gallery](http://localhost:4242). On a new installation, it says **No artifacts yet.**
If the gallery does not open, see [Troubleshooting](docs/troubleshooting.md).

## Publish your first artifact

[Connect Codex or Claude Code](docs/connect.md) to <http://localhost:4242/mcp>.
Then give your agent this request.

> Use Muninn to publish a Markdown note called “First note” in the project “Demo”.
> Put “Hello from Muninn” in the note. Send me the link.

Open the link to read the note. Refresh the gallery to find **First note** under **Demo**.

Ask your agent for a revision.

> Publish a revision in “Demo” as a new Markdown note called “Second note”.
> Use the text “Hello again”. Send me the new link.

Open both links. The first still says “Hello from Muninn”. The second says “Hello again”.

You can also [publish a note with curl](docs/publish.md#publish-a-note-with-curl).

To stop the server, run the following command. Docker keeps your files and database.

```sh
pnpm docker:stop
```

## Where to go next

- [Publish files, embed images, and group revisions](docs/publish.md)
- [Set up owner login and API keys](docs/owner-login.md)
- [Configure Docker and back up your data](docs/docker.md)
- [Deploy to Cloudflare Workers](docs/cloudflare.md) (experimental)
- [Explore all documentation](docs/README.md)

See [Contributing](CONTRIBUTING.md) to run Muninn from source or propose a change.
Muninn uses the [MIT license](LICENSE).
