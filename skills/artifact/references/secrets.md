# Exchange one-time secrets

Keep secret contents out of the transcript. Never print, log, inspect, or pass them to
an MCP tool. Pipe the bytes directly between Muninn and the program that needs them.
Protect view links, handles, and transfer URLs.

## Send a secret to the owner

1. Call `create_secret_upload` with a short `label` that does not reveal the value.
   For a file, include `filename`. The optional `ttlSeconds` sets the lifetime after upload.
   The default is 24 hours. The range is 1 hour to 7 days.
2. Use the single-use `uploadUrl` within 15 minutes. Send 1 byte to 64 KiB.
   Choose the command that matches the source.

   For an environment variable, preserve the exact value without a trailing newline.

   ```sh
   printf '%s' "$TOKEN" | curl -fsS --data-binary @- "$uploadUrl"
   ```

   For a file, replace `key.pem` with its path.

   ```sh
   curl -fsS --data-binary @key.pem "$uploadUrl"
   ```

3. Give the owner the returned view link. Anyone with that link can reveal the secret once.
   If the upload returns no link, call `create_secret_upload` again.
4. To check whether the owner read the secret, call `secret_status` with its ID or view link.

## Receive a secret from the owner

1. Call `claim_secret` with the owner's `sec_<id>.<key>` handle.
2. Use the returned `downloadUrl` within 5 minutes. Pipe the download into the intended command.
   For example, use the following pipeline only for a requested GitHub CLI login.

   ```bash
   set -o pipefail
   curl -fsS -X POST "$downloadUrl" | gh auth login --with-token
   ```

3. If the claim or pipeline fails, ask for a new secret. Never retry a download or inspect
   the output. A successful download deletes the contents from Muninn.

[Return to the artifact skill](../SKILL.md)
