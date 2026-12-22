# Troubleshooting

## Docker does not start

Run the Docker check from the repository root.

```sh
pnpm docker:check
```

| Message or symptom | What to check |
| --- | --- |
| `Docker CLI not found` | Install Docker Desktop or Docker Engine. |
| `Docker daemon is unavailable` | Start Docker Desktop or the Docker service. |
| `Docker Compose v2 is unavailable` | Install the Compose plugin. If you intended to use the default helper, check for a local `docker-compose.yaml`. |
| A mount fails validation | Use [three different sources](configuration.md#docker-storage) without commas. Create bind directories first. Give UID 1000 write access. |
| Port 4242 is in use | [Change the port](docker.md#change-the-settings) in `.env`. |
| An `ARTIFACTS_*` setting stops startup | [Rename the old variables](docker.md#upgrade-from-artifacts) in all environment files and in the shell. |

If the container exists, inspect the logs.

```sh
pnpm docker:logs
```

## A link opens the wrong server

Check `MUNINN_PUBLIC_BASE_URL`. Use the address that the reader's browser can reach.
A link to `localhost` always points to the reader's own computer.

Restart Muninn after you change the setting. Ask your agent to list the artifacts again
to get the new URLs. The setting does not change URLs already written into documents.

## The agent cannot connect

Check the address first. The Docker endpoint is `http://localhost:4242/mcp`.
The development endpoint is `http://localhost:4243/mcp`.

- For **HTTP 401**, check the [client's API key](connect.md#server-with-owner-login).
  Restart the client after you set the environment variable.
- For **HTTP 403**, check the client origin. Muninn rejects browsers on another origin.
  This includes MCP Inspector in direct mode. Try a command-line client.
- For **HTTP 405**, check the request method. Opening `/mcp` in a browser sends a GET.
  Use a client that sends MCP requests by POST, or try the [local curl example](publish.md#publish-a-note-with-curl).

## Login fails

Check that the password contains at least 16 characters. For HTTP 429, wait for the interval
in the `Retry-After` header. If all users share one limit behind a proxy,
[check the client address setting](owner-login.md#configure-a-reverse-proxy).

If the Worker returns HTTP 500, read the setting name in the response.
For an old `ARTIFACTS_*` binding, rename it to the indicated `MUNINN_*` name or remove the
obsolete binding. Check that [both Worker secrets](cloudflare.md#deploy-and-configure-the-worker)
are valid. Setting them again does not remove a legacy binding.

## An image or preview is missing

Open the artifact itself first. If you removed the image, publish a new image and a new
document that uses its URL. If login is on, [check the URL format](rendering.md#embedded-files-with-owner-login).

If the original opens, refresh the gallery before uploading another copy.
PDFs always use [placeholders](rendering.md#gallery-previews).

- On Node.js, check the server logs for Chromium errors. If necessary, set
  `MUNINN_CHROMIUM_PATH`. Restart the server to retry missing and outdated previews.
- On [Cloudflare](cloudflare.md#check-gallery-previews), check the queue backlog and Worker logs.
  Verify that the producer and consumer use the same queue. Check Browser Rendering
  limits and confirm that `MUNINN_PUBLIC_BASE_URL` reaches this Worker.
  If the log says `Daily browser time exhausted`, preview work pauses until midnight UTC.
  An empty queue can be normal during the pause. Keep the originals in place.
  After reset, the scheduled scan queues eligible missing and outdated previews every 10 minutes.
  After a failed render, the Worker waits up to one day before it tries that file again.
  To retry a file before its wait ends, delete its `thumb-failures/<id>` object from the R2 bucket.
  Deleting the object does not queue the file. The next scan queues it when browser time is available.

[All guides](README.md)
