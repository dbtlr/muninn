# Muninn documentation

New to Muninn? [Start the server and publish your first note](../README.md#start-muninn-with-docker).

## Use Muninn

| I want to… | Start here |
| --- | --- |
| Set up a client or install the optional skill | [Connect an agent](connect.md) |
| Publish a report, replace an image, or compare drafts | [Publish artifacts](publish.md) |
| Look up fields, file types, and limits | [MCP tool reference](mcp.md) |
| Send a password or key file once | [Exchange one-time secrets](secrets.md) |
| Check what works in a document or preview | [How Muninn displays artifacts](rendering.md) |

## Run a server

- [Run Muninn with Docker](docker.md) covers startup, updates, and the move from Artifacts.
- [Set up owner login](owner-login.md) covers HTTPS, proxies, sessions, and API keys.
- [Configuration reference](configuration.md) lists the settings for Docker, Node.js, and Cloudflare.
- [Back up and restore a Node.js installation](backups.md) explains which files belong together.
- [Deploy to Cloudflare Workers](cloudflare.md) covers D1, R2, and local testing.
- [Troubleshooting](troubleshooting.md) starts with the symptom you see.
- [Security policy](../SECURITY.md) explains who can use each link and how to report a problem.

## Work on Muninn

- [Contribute a change](../CONTRIBUTING.md)
- [Run the development server and tests](development.md)
- [Read Muninn's product principles](principles.md)
- [Explore the architecture and code](architecture.md)
- [Follow the design contract for pages](../DESIGN.md)
- [Add a database migration](../migrations/README.md)
