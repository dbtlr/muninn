# Deploy to Cloudflare Workers

The experimental Worker renders pages with the same application as the Node.js server.
It uses D1 for metadata and R2 for files. Workers Static Assets serves stylesheets, scripts,
and icons. The Worker always requires owner login.

Use **Workers Paid**. Rendering Markdown can exceed the free plan's CPU limit.
Use a `workers.dev` address or a dedicated custom domain. The Browser Rendering controls
match hostnames only. A Workers route that shares a hostname with another server is unsupported.

[Install the project dependencies](development.md#install-dependencies) before you start.
Run commands from the repository root. For a local test, [skip the deployment](#test-locally).

## Create the database once

Sign in to the Cloudflare account that will host Muninn.

```sh
pnpm exec wrangler login
```

Create the database on the existing `MUNINN_DB` binding.

```sh
pnpm exec wrangler d1 create muninn --binding MUNINN_DB --update-config
```

Wrangler writes the database ID into [wrangler.jsonc](../wrangler.jsonc) and reformats the file.
Keep this change on your deployment branch. Exclude it from pull requests to this project.

## Deploy and configure the Worker

The next command applies pending migrations to the remote database **before** it deploys
the Worker. Run it only for the installation you intend to update.

```sh
pnpm worker:deploy
```

On the first deployment, Wrangler creates the R2 bucket `muninn-muninn-bucket`.
It keeps the binding on later deployments without writing the bucket name to the config file.

Set both values as secrets. Wrangler replaces ordinary variables that the config file omits.

1. Enter a long, random password of at least 16 characters when prompted.

   ```sh
   pnpm exec wrangler secret put MUNINN_OWNER_PASSWORD
   ```

2. Enter the full Worker URL, such as `https://muninn.example.com`.

   ```sh
   pnpm exec wrangler secret put MUNINN_PUBLIC_BASE_URL
   ```

3. Open the Worker URL. Log in and [create an API key](owner-login.md#create-an-api-key).

Until both settings are valid, requests that reach the Worker return HTTP 500.
The error names the setting. Cloudflare can still serve static files.

## Test locally

Create an ignored `.dev.vars` file. Set `MUNINN_OWNER_PASSWORD` to a local test password
and `MUNINN_PUBLIC_BASE_URL` to the local address, usually `http://localhost:8787`.

Apply migrations to local D1 and start the development server.

```sh
pnpm exec wrangler d1 migrations apply MUNINN_DB --local
pnpm worker:dev
```

Use the address that Wrangler prints. Keep the server on loopback.
Local Wrangler trusts a client-supplied `CF-Connecting-IP` header.

## What differs from Node.js

- Cloudflare supplies the client address for login limits.
- A Cron Trigger removes expired secrets every 10 minutes.
- Gallery cards show a stored preview or a placeholder. The Worker does not yet call the
  Browser Rendering code. Browser Rendering has separate limits on launches and sessions.
- The Worker stores rendered Markdown in R2 because the HTML can exceed the D1 row limit.

See [Architecture](architecture.md) and the [Worker decision](decisions/0009-cloudflare-workers-profile.md)
for the reasons behind these differences.
