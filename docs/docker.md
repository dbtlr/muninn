# Run Muninn with Docker

If the repository root contains `docker-compose.yaml`, [follow the Compose instructions](#use-docker-compose).
Otherwise, the [quickstart](../README.md#start-muninn-with-docker) builds a local image and starts
a container named `muninn`. The helper publishes the port on `127.0.0.1`.
It uses three named volumes and needs no configuration file.

If you have an older **Artifacts** installation, [migrate it first](#upgrade-from-artifacts).

## Change the settings

These steps use the default helper without Compose. Run commands from the repository root.
If you have no `.env` file yet, copy the example.

```sh
cp .env.example .env
```

Edit `.env`. Uncomment only the [settings](configuration.md) you need.
For example, to use port 5050, add this line.

```dotenv
MUNINN_PORT=5050
```

Start the container again to apply your settings.

```sh
pnpm docker:check
pnpm docker:start
```

Without Compose, the helper builds `muninn:local` and waits for a healthy container.
With the example above, open <http://localhost:5050>.

## Check the service

Check the container status.

```sh
docker ps --filter name=muninn
```

To follow the logs, run this command. Press **Ctrl+C** to stop following them.

```sh
pnpm docker:logs
```

To stop the container, run this command. The volumes stay in place.

```sh
pnpm docker:stop
```

## Update an installation

1. [Back up the database and files together](backups.md).
2. Check out the revision you want to run.
3. Install the dependencies for that revision.

   ```sh
   pnpm install --frozen-lockfile
   ```

4. Start Muninn.

   ```sh
   pnpm docker:start
   ```

Muninn applies pending SQL migrations on startup. If you need to return to an older revision,
restore the matching backup first. A container rollback cannot undo a database migration.

## Use Docker Compose

If `docker-compose.yaml` exists in the repository root, the helper uses Docker Compose.
Use Compose v2 or later. Your local file controls ports, volumes, and environment variables.
Keep the service private while you check its settings.

Compose reads `.env` to fill in values in the YAML file. A setting in `.env` alone
does not reach the container. To enable owner login, add these entries to your existing
service. Replace `muninn` with your service name. Keep the values in your protected environment.

```yaml
services:
  muninn:
    environment:
      MUNINN_OWNER_PASSWORD: "${MUNINN_OWNER_PASSWORD:?Set the owner password}"
      MUNINN_PUBLIC_BASE_URL: "${MUNINN_PUBLIC_BASE_URL:?Set the public URL}"
```

This example requires both values. Check the file without printing the resolved settings.

```sh
docker compose --file docker-compose.yaml config --quiet
pnpm docker:start
```

Compose starts services in the background. The command can return before Muninn is healthy.
Check the status and wait for the health check to pass.

```sh
docker compose --file docker-compose.yaml ps
```

If you enabled login, open the gallery in a private window. Verify that you see the login
form before allowing other clients to connect. The [owner login guide](owner-login.md)
explains how to create API keys.

The stop command takes the Compose project down. For a restore,
[map the restored volumes in Compose](backups.md#docker-compose).

## Upgrade from Artifacts

The [rename to Muninn](decisions/0007-rename-to-muninn.md) kept the existing volume names,
database file, MCP tool names, and artifact paths.

1. Check that the old `artifacts` container belongs to this installation.
2. Stop the old container.

   ```sh
   docker stop artifacts
   ```

3. [Back up its files and database](backups.md) before removing the container.
4. For the old Docker helper, remove the stopped container. This leaves the named volumes intact.

   ```sh
   docker rm artifacts
   ```

5. Change every `ARTIFACTS_` variable prefix to `MUNINN_`. Check the shell, environment files,
   and any private Compose file. An old variable stops startup.
6. [Start Muninn](../README.md#start-muninn-with-docker) with the existing volumes.
7. [Register the server as `muninn`](connect.md) in each agent client.

For startup errors, see [Troubleshooting](troubleshooting.md).
