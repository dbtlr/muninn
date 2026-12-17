# Add a database migration

Node.js and Cloudflare D1 use the same SQL files. Each file records a change to the
metadata schema. Never edit or rename a migration that has shipped.

## Add the next file

1. Find the highest number in this directory.
2. Create a file with the next four-digit number and a short name. Follow the form `NNNN-name.sql`.
3. Use SQLite statements that D1 accepts. Leave out `BEGIN` and `COMMIT`.
4. If Node.js can reverse the change, add a file of the same name under `down/`.
5. Run the [project checks](../docs/development.md#run-the-checks) to test both runtimes.

The binary artifact migration shows how the files pair up.

```text
migrations/
|-- 0002-binary-artifact-schema.sql        Apply on Node.js and D1
`-- down/
    `-- 0002-binary-artifact-schema.sql    Reverse on Node.js only
```

## Protect existing data

If a migration could lose data, add a guard before the change. Insert a row into a
temporary working table with a named `CHECK` constraint. Make the constraint fail when the
data cannot fit the target schema. The constraint name becomes the error message.

See the [guard against an unsafe downgrade](down/0002-binary-artifact-schema.sql).
For operator recovery, see [Back up and restore](../docs/backups.md).

## How migrations run

The [Node.js runner](../src/data/sqlite-migrations.ts) uses Umzug at startup.
It applies the files in name order within one transaction. It records each name without
`.sql` in `artifact_migrations`. A failure rolls back the run. A reverse migration fails
if the corresponding file is missing.

Wrangler applies the top-level SQL files to D1 before [Worker deployment](../docs/cloudflare.md).
D1 rejects transaction statements and has no reverse migrations.
