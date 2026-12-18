# Security policy

## Report a vulnerability

Email [hi@dbtlr.com](mailto:hi@dbtlr.com) privately. Include the affected behavior, steps to
reproduce it, the impact, and any mitigation you know. Do not open a public issue for an
unresolved vulnerability.

Muninn is unversioned pre-alpha software. It has no supported releases or guaranteed
backports. Response and fix times depend on the issue.

## Choose who can reach Muninn

**Node.js and Docker start without authentication by default.** Anyone who can reach the
server can list, read, publish, and delete artifacts. They can also call the secret tools.
Keep this setup on loopback or a trusted internal network.

For remote access, use HTTPS and [enable owner login](docs/owner-login.md).
If a reverse proxy handles authentication instead, protect every route, including `/mcp`.
Prevent direct access to the server. Plain HTTP exposes passwords and session cookies in transit.

The [Cloudflare Worker](docs/cloudflare.md) always requires an owner password.

## Access with owner login

Muninn has one owner. An ordinary artifact link does not give another person access.

| Request | What grants access |
| --- | --- |
| Gallery, viewer at `/view/:id`, API key management, and new secret form | Owner session |
| Artifact at `/a/:id` | Owner session or a valid [signed URL](#signed-artifact-links) for that artifact |
| Download at `/a/:id/download` | Owner session. A signed URL does not grant it. |
| MCP tools at `/mcp` | API key in the `Authorization: Bearer <key>` header |
| Secret upload or download | Single-use URL with a token |
| Secret view page | Anyone with the URL can see the label of a pending secret. |
| Secret reveal | Key from the full view link |
| Login form, static assets, and site icons | Public |

A session lasts seven days. Muninn stores a keyed hash of the session token.
The cookie uses `HttpOnly` and `SameSite=Lax`. An HTTPS public base URL adds `Secure`.
The database stores only a SHA-256 hash of each API key.

**Changing the owner password ends sessions but leaves API keys valid.**
If the password leaks, change it, [revoke all keys](docs/owner-login.md#revoke-access),
and issue new keys to your agents.

### Browser requests

With owner login, Muninn checks the origin of form submissions and secret reveals.
It rejects missing, foreign, or `null` origins. Secret upload and download POSTs use their
own tokens and do not require an origin.

In either mode, `/mcp` accepts requests without an `Origin` header. If a client sends one,
it must match the request origin or the configured public origin. This rule blocks calls from
other websites and sandboxed artifacts. It cannot authenticate a command-line client.

With login enabled, other pages cannot frame the login, key management, gallery, or
viewer pages. Artifacts under `/a/` can appear in frames. The viewer frames a PDF or HTML
artifact from its `/a/:id` link and keeps the response's own headers. It shows Markdown and
text on its own page, from the same rendering as their `/a/:id` link.
[HTML artifacts](docs/rendering.md#html) run scripts in an isolated browser origin, inside
the viewer as well. Never store secrets in artifacts.

### Signed artifact links

A signed URL permits `GET` or `HEAD` for one artifact. A preview URL lasts 60 seconds.
An [embedded file URL](docs/rendering.md#embedded-files-with-owner-login) lasts 10 to 15 minutes.
Without a session, an invalid or expired signature returns HTTP 403.

Muninn signs the artifact ID and expiry with HMAC-SHA-256. The database holds a random key
for each hour. Muninn checks only the current and previous hours' keys.

Scripts in an HTML artifact can read its signed links and send them to another site.
Review third-party scripts and markup before publication. A script can expose a referenced
artifact to anyone who receives its signed link while the link is valid.

### One-time secrets

A [one-time secret](docs/secrets.md) has a separate encryption key. Muninn stores the encrypted
contents without the plaintext key. Anyone with the full view link can reveal the secret once.
Protect a secret handle as carefully as the full view link, even with owner login on.
If either leaks, treat the secret as exposed. Replace the affected password or revoke the token.

Upload and download URLs include tokens in their paths. Keep these URLs out of logs.
The secret contents travel outside MCP. A successful read deletes the stored contents.
