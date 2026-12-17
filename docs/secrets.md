# Exchange one-time secrets

Use a one-time secret to send a token, password, or key file between you and your agent.
Secrets stay out of the gallery. A successful read deletes the contents from Muninn.

> [!WARNING]
> Anyone with a complete view link can reveal the secret once, even with owner login on.
> Protect the link, the handle, and transfer URLs. Use HTTPS outside loopback.
> Never put the secret itself in an artifact, a prompt, or an MCP call.

## Send a secret to your agent

1. In the gallery, select **New secret**.
2. Give the secret a label that you can share. Leave the value out of the label.
3. Enter the secret. The form stores line breaks as LF.
4. Choose an expiry of 1 hour, 24 hours, or 7 days.
5. Select **Seal secret**.
6. Copy the handle, which starts with `sec_`. Muninn shows it only once.
7. Give the handle to your agent. Specify which program needs the secret.

The agent calls `claim_secret` with the handle. With owner login on, this call needs an API key.
The resulting download URL works once for up to 5 minutes. The agent pipes the response
directly into the program that needs it.

For example, if the secret is a GitHub token and you intend to sign in with GitHub CLI,
the agent can use this Bash pipeline. Here, `downloadUrl` holds the URL from `claim_secret`.

```bash
set -o pipefail
curl -fsS -X POST "$downloadUrl" | gh auth login --with-token
```

If the transfer fails, create a new secret. The download may already have consumed the first one.

## Receive a secret from your agent

Ask the agent to send you a one-time secret through Muninn. The agent follows these steps.

1. Call `create_secret_upload` with a label. For a file, include `filename`.
2. Use the returned `uploadUrl` within 15 minutes. Choose one of the commands below.
3. Send the returned view link to the owner. If the upload returns no link, request a new upload URL.

For a token already in the agent's environment, this command preserves the value without
adding a newline.

```sh
printf '%s' "$TOKEN" | curl -fsS --data-binary @- "$uploadUrl"
```

For a file, replace `key.pem` with the file path.

```sh
curl -fsS --data-binary @key.pem "$uploadUrl"
```

Open the view link in a browser with JavaScript enabled. Check the label before you select
**Reveal once**. Copy the text or download the file before you close the page.

```mermaid
sequenceDiagram
    participant A as Agent
    participant M as Muninn
    participant O as Owner
    A->>M: Request an upload URL through MCP
    M-->>A: Single-use URL
    A->>M: Upload bytes over HTTP
    M-->>A: View link with the key
    A-->>O: Send the link privately
    O->>M: Open the link
    M-->>O: Label and expiry
    O->>M: Reveal once
    M-->>O: Secret contents
    Note over M: The stored contents are gone
```

Opening a link does not consume the secret. The key follows `#` in the view link.
The browser sends it to Muninn only when you reveal the secret.

## Check a transfer

A secret holds 1 byte to 64 KiB. It expires unread after 24 hours by default.
The agent can set `ttlSeconds` to a whole number from 3,600 to 604,800 when it requests an upload.

Use `secret_status` with the ID, link, or handle to check the transfer without reading it.
Muninn keeps the status of a read or expired secret for about a day.
After cleanup, the status becomes `unknown`.

If the page says **Nothing to reveal**, the link is unknown, expired, or already used.
Ask the sender for a new link.

See [How Muninn protects secrets](decisions/0008-one-time-secrets.md) and the
[MCP tool reference](mcp.md#one-time-secret-tools).
