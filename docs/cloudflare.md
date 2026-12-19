# Deploy to Cloudflare Workers

The experimental Worker renders pages with the same application as the Node.js server.
It uses D1 for metadata and R2 for files. Workers Static Assets serves stylesheets, scripts,
and icons. The Worker always requires owner login.

Use **Workers Paid**. Rendering Markdown can exceed the free plan's CPU limit.
Use a `workers.dev` address or a dedicated custom domain. The Browser Rendering controls
match hostnames only. A Workers route that shares a hostname with another server is unsupported.

Gallery previews use Cloudflare Queues and Browser Rendering. Check the account's usage
limits and pricing before deployment. The first backfill can render every eligible file
already in the gallery.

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

Give each installation its own queue. The default is `muninn-thumbnails`.
If that name is in use by another installation, change both `queue` entries in
[wrangler.jsonc](../wrangler.jsonc). Keep the producer binding named `MUNINN_THUMBNAILS`.

If you maintain a separate deployment configuration, copy the `browser`, `queues`
and `triggers` sections into it before upgrading. Keep your existing D1 and R2 bindings.

The next command applies pending migrations to the remote database **before** it deploys
the Worker. Run it only for the installation you intend to update.

```sh
pnpm worker:deploy
```

Wrangler provisions the named queue and connects the Worker as its producer and consumer.
On the first deployment, Wrangler also creates the R2 bucket `muninn-muninn-bucket`.
An interactive deployment can write the bucket name into the configuration.
Later deployments retain the existing binding even if the configuration omits the name.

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

## Check gallery previews

Publish an image, an HTML file, and a Markdown document. Open each original.
Refresh the gallery after the queue has processed the files. Each card should show
its own preview. For an existing library, allow time for the next scheduled scan
and the queue backlog. You do not need to republish existing files.

The queue carries only artifact IDs. The consumer renders one file at a time,
reuses a browser session across a batch, and saves JPEGs in R2. If the browser
service is unavailable, the queue retries the affected message up to three times.

The scheduled scan checks for missing and [outdated](rendering.md#refresh-previews-after-a-look-change) JPEGs every 10 minutes,
independently of queue retries.
If a file fails to render or the renderer declines it, the Worker waits before it tries again.
The wait is one hour after the first failure. It doubles after each failure, up to one day.
During the wait, the scan skips the file and the consumer does not open a page for queued copies.
The Worker records each wait as an R2 object under `thumb-failures/<id>`.
A stored preview or the removal of the file deletes the record.
An unavailable browser service does not start a wait. The queue retries those messages instead.
See [Troubleshooting](troubleshooting.md#an-image-or-preview-is-missing) if placeholders persist.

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
- A Cron Trigger removes expired secrets and queues missing and outdated previews every 10 minutes.
- Markdown previews show Mermaid source. Open the document to see its diagrams.
- The Worker stores rendered Markdown in R2 because the HTML can exceed the D1 row limit.

See [Architecture](architecture.md) for the rules both runtimes share.
