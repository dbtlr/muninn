# Work on Muninn

Muninn is unversioned pre-alpha software. Keep changes small. Record decisions that are hard
to reverse in [docs/decisions](docs/decisions/README.md).

## Preserve the security model

On Node.js, an unset `MUNINN_OWNER_PASSWORD` means no authentication. Preserve this behavior
for trusted networks. Setting the password enables [single-owner login](docs/decisions/0001-opt-in-owner-auth.md).
The [Cloudflare Worker](docs/decisions/0009-cloudflare-workers-profile.md) always requires it.

Treat `src/auth/` and `src/secrets/` as security code. Read the
[one-time secret decision](docs/decisions/0008-one-time-secrets.md) before changing transfers.

The owner's agents publish most artifacts. Consider compromised third-party scripts and
untrusted text in generated HTML. For internet access, check login, `/mcp`, and misuse of
signed URLs for file hosting. Prefer the simpler option when extra protection helps only
against a hostile author.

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
