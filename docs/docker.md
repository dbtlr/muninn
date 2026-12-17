# Run Muninn with Docker

The [quickstart](../README.md#start-muninn-with-docker) builds a local image and starts
a container named `muninn`. The helper publishes the port on `127.0.0.1`.
It uses three named volumes and needs no configuration file.

If you have an older **Artifacts** installation, [migrate it first](#upgrade-from-artifacts).

## Change the settings

Run all commands from the repository root. If you have no `.env` file yet, copy the example.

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

The helper builds `muninn:local` and waits for a healthy container.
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

If `docker-compose.yaml` exists in the repository root, the helper uses Docker Compose v2.
The file stays out of Git. Your Compose file controls ports, volumes, and environment variables.
Check that it preserves your data and limits network access.

The start command builds and starts the services in the background. The stop command
takes the Compose project down. Check readiness with Compose.

```sh
docker compose --file docker-compose.yaml ps
```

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
