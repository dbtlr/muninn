# Back up and restore a Node.js installation

An artifact needs both its database record and its file. Stop all writers before you
copy either store. Always restore both from the same backup.

The database also holds owner sessions, API key hashes, signing keys, and encrypted secrets.
Restrict access to the backup. The previews are disposable. Muninn regenerates missing ones
at startup.

## Back up the default Docker volumes

Use these commands for the default named volumes only. If you use Compose or custom volumes,
check the running container's mounts before you stop it. Substitute its actual volume names
throughout the backup steps. Compose can add a project prefix to a volume name.

Replace `muninn` with your container name. The output pairs each volume name or host path
with its path inside the container.

```sh
docker inspect --format '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name .Destination}}{{else}}{{println .Source .Destination}}{{end}}{{end}}' muninn
```

For host directories, follow the [bind mount instructions](#back-up-bind-mounts-or-a-direct-nodejs-server).
Run the commands in one shell from the repository root.

1. Stop Muninn.

   ```sh
   pnpm docker:stop
   ```

2. Verify that both volumes exist. If either name is missing, stop and find the correct volumes.

   ```sh
   docker volume inspect artifacts-files artifacts-database
   ```

3. Create a private directory for this backup.

   ```sh
   mkdir -p backups
   backup=$(mktemp -d "$PWD/backups/muninn.XXXXXXXX")
   printf '%s\n' "$backup"
   ```

4. Export each volume to its own archive in that directory.

   ```sh
   docker run --rm \
     --mount source=artifacts-files,target=/source,readonly \
     --mount "type=bind,source=$backup,target=/backup" \
     alpine tar -czf /backup/files.tgz -C /source .

   docker run --rm \
     --mount source=artifacts-database,target=/source,readonly \
     --mount "type=bind,source=$backup,target=/backup" \
     alpine tar -czf /backup/database.tgz -C /source .
   ```

5. Check that both archives open and contain the expected files.

   ```sh
   tar -tzf "$backup/files.tgz"
   tar -tzf "$backup/database.tgz"
   ```

6. Keep the two archives together in a safe location. If you only needed a backup, restart Muninn.

   ```sh
   pnpm docker:start
   ```

## Restore into new Docker volumes

Keep the original volumes intact until you verify the restore. Use a compatible version
of Muninn. If you use the example names below, confirm that no volumes have those names.

> [!WARNING]
> A backup can restore sessions, revoked API keys, and one-time secrets.
> Block access from clients and reverse proxies before you start the restore.
> Keep the service isolated until you [check access and data](#check-access-and-data).

1. Stop Muninn.

   ```sh
   pnpm docker:stop
   ```

2. Set `backup` to the absolute path of the directory that contains the two archives.
   If you still have the same shell open, the variable already points there.
3. Extract each archive into its own new volume.

   ```sh
   docker run --rm \
     --mount "type=bind,source=$backup,target=/backup,readonly" \
     --mount source=muninn-restored-files,target=/restore \
     alpine tar -xzf /backup/files.tgz -C /restore

   docker run --rm \
     --mount "type=bind,source=$backup,target=/backup,readonly" \
     --mount source=muninn-restored-database,target=/restore \
     alpine tar -xzf /backup/database.tgz -C /restore
   ```

4. If you use owner login, set a new random owner password before startup.
   With the old password, sessions that ended after the backup can work again.
   A new password invalidates those sessions but leaves API keys valid.
5. Select the restored volumes for [the default helper](#default-docker-helper) or
   [Docker Compose](#docker-compose). Use a fresh preview volume in either case.

### Default Docker helper

Without `docker-compose.yaml`, set these values in `.env`.

```dotenv
MUNINN_FILES_MOUNT=muninn-restored-files
MUNINN_DATABASE_MOUNT=muninn-restored-database
MUNINN_THUMBS_MOUNT=muninn-restored-thumbs
```

Exported values override the file. To use all three values from `.env`, clear the
mount settings in the shell you will use to start Muninn.

```sh
unset MUNINN_FILES_MOUNT MUNINN_DATABASE_MOUNT MUNINN_THUMBS_MOUNT
```

Continue to [Check access and data](#check-access-and-data).

### Docker Compose

Update the volume mappings in your existing `docker-compose.yaml`. The helper's mount
settings have no effect unless your Compose file uses them. Adapt this example to your
service name. Keep your other settings, including [owner login](docker.md#use-docker-compose).

```yaml
services:
  muninn:
    volumes:
      - files:/app/data/files
      - database:/app/data/database
      - thumbs:/app/data/thumbs
volumes:
  files:
    external: true
    name: muninn-restored-files
  database:
    external: true
    name: muninn-restored-database
  thumbs:
    name: muninn-restored-thumbs
```

The explicit names prevent Compose from adding a project prefix. With `external: true`,
Compose requires the restored volumes to exist. It can create the new preview volume.

### Check access and data

For a direct Node.js server, skip the Docker commands. Check the configured paths instead.

1. Start Muninn with client access still blocked.

   ```sh
   pnpm docker:start
   ```

2. If you use Compose, [check readiness](docker.md#use-docker-compose).
3. Verify the running container's mounts. Replace `muninn` with your container name.

   ```sh
   docker inspect --format '{{range .Mounts}}{{println .Name .Destination}}{{end}}' muninn
   ```

   Check each name against the restored files, database, and new preview volume.
   If any path uses the wrong volume, stop Muninn and correct the mapping.
4. If you use owner login, sign in with the new password. On **API keys**, revoke any key
   that should no longer work. If in doubt, [revoke all keys](owner-login.md#revoke-access).
5. Check whether the backup could contain one-time secrets that someone has since read.
   Replace any affected credentials before you reconnect clients.
6. Open a known document and check its embedded files.
7. Restore client access only after these checks pass.

## Back up bind mounts or a direct Node.js server

Stop the service. Copy the entire database directory and the artifact files directory.
Preserve ownership and permissions. To restore, put both copies back while the service
is stopped. Keep the service isolated. If login is enabled, change the owner password
before startup. Restart with the matching paths. Follow the [access and data checks](#check-access-and-data)
before you allow clients to connect.

## Recover from a migration

Older builds may fail to read an upgraded database. Restore the backup from before the
migration with its matching build. Muninn offers no command to reverse migrations.

The [binary schema migration](../migrations/down/0002-binary-artifact-schema.sql) rejects a
downgrade if any artifact has binary content, a filename, or a collection.
The [migration guide](../migrations/README.md) explains how the guard works.
