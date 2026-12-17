# Back up and restore a Node.js installation

An artifact needs both its database record and its file. Stop all writers before you
copy either store. Always restore both from the same backup.

The database also holds owner sessions, API key hashes, signing keys, and encrypted secrets.
Restrict access to the backup. The previews are disposable. Muninn regenerates missing ones
at startup.

## Back up the default Docker volumes

Use these commands for the default named volumes only. If you changed the mounts, check
your [storage settings](configuration.md#docker-storage) first.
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

4. Set the following values in `.env`. Use a fresh preview volume to avoid stale thumbnails.

   ```dotenv
   MUNINN_FILES_MOUNT=muninn-restored-files
   MUNINN_DATABASE_MOUNT=muninn-restored-database
   MUNINN_THUMBS_MOUNT=muninn-restored-thumbs
   ```

5. Restart Muninn.

   ```sh
   pnpm docker:start
   ```

6. Open a known document and check its embedded files.

Review the restored API keys and any one-time secrets. A backup can restore data that
you deleted or revoked after the backup.

## Back up bind mounts or a direct Node.js server

Stop the service. Copy the entire database directory and the artifact files directory.
Preserve ownership and permissions. To restore, put both copies back while the service
is stopped. Restart with the matching settings.

## Recover from a migration

Older builds may fail to read an upgraded database. Restore the backup from before the
migration with its matching build. Muninn offers no command to reverse migrations.

The [binary schema migration](../migrations/down/0002-binary-artifact-schema.sql) rejects a
downgrade if any artifact has binary content, a filename, or a collection.
The [migration guide](../migrations/README.md) explains how the guard works.
