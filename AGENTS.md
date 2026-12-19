# Work on Muninn

Muninn is unversioned pre-alpha software. Keep changes small. Check plans and reviews
against the [product principles](docs/principles.md) and [architecture](docs/architecture.md).

Add a principle only when it settles a recurring choice between reasonable alternatives.
Document a constraint when the code alone leaves its purpose unclear. Keep each rule in one
place. Agree on changes to these rules and update them in place with the work they govern.

## Preserve the security model

Treat `src/auth/` and `src/secrets/` as security code. Check both runtimes against the
[access rules](SECURITY.md#access-with-owner-login), including login, `/mcp`, and signed URLs.
Before changing transfers, read the [one-time secret policy](SECURITY.md#one-time-secrets)
and [transfer guide](docs/secrets.md).

## Follow the design contract

Read [DESIGN.md](DESIGN.md) before you design, build, or review a page. Use its tokens,
components, and checks. Change the contract in the same change as the pages it governs.

## Write documentation

Use ASD-STE100 as a guide. Aim for 20 words per instruction and 25 per descriptive sentence.
Put conditions first. Give one action per step. Keep exact technical names and favor clarity
over strict word counts.

Keep the README focused on the first successful run. Put details in small, linked pages under
[docs/](docs/README.md). Use fenced shell blocks for commands and annotated ASCII trees for
directories. Explain flows with Mermaid and a short text summary. Check links, commands,
and diagrams before submission.

## Check both entry points

Node.js starts in `src/server.ts`. Cloudflare Workers start in `src/worker.ts`.
Code that the Worker reaches may import only what workerd provides under `nodejs_compat`.
The final check below builds the Worker and rejects Node-only imports.

```sh
pnpm fmt
pnpm lint
pnpm test
pnpm build
pnpm worker:check
```

For Docker changes, also check Docker and build the image.

```sh
pnpm docker:check
pnpm docker:build
```
