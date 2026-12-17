# Set up owner login

Use an owner password to limit the gallery to one person. Your agents use separate API keys.
Before you allow remote access, configure HTTPS and read the [security policy](../SECURITY.md).

## Enable login on Node.js or Docker

1. Generate a long, random password with at least 16 characters.
2. Set `MUNINN_OWNER_PASSWORD` in the server environment. For Docker, you can use the ignored
   `.env` file. Restrict access to the file. Without Compose, the helper passes the password
   to Docker by name.
3. Set `MUNINN_PUBLIC_BASE_URL` to the address your browser uses, including `https://` for remote
   access. This setting does not configure TLS. Terminate HTTPS at your proxy.
4. If you use `docker-compose.yaml`, [forward both settings to the service](docker.md#use-docker-compose).
   Skip the next step if you already restarted it there.
5. Restart the service. For Docker, run the following command.

   ```sh
   pnpm docker:start
   ```

6. Open the gallery in a private window. Check that Muninn asks you to log in.
7. Log in with your password.

A blank or short password stops startup. If you unset the variable on Node.js, the server
runs without login. On [Cloudflare Workers](cloudflare.md), the password is mandatory.

## Create an API key

1. In the gallery, select **API keys**.
2. Give the key a name that identifies the client.
3. Select **Create key**.
4. Copy the key immediately. Muninn shows it once.
5. [Connect the client](connect.md#server-with-owner-login) with the key.

The key page shows when you created each key and when the client last used it.
Keys do not expire. A session cookie cannot authorize MCP calls.

## Configure a reverse proxy

By default, Node.js counts login attempts by the address of the connection.
Behind a proxy, every client can share the proxy's limit.

Only set `MUNINN_CLIENT_ADDRESS_HEADER` if the proxy controls the header and clients
cannot reach Muninn directly. Otherwise, a client can supply a false address.
Use the header your proxy sets, such as `X-Real-IP` or `X-Forwarded-For`.
Muninn uses the last entry in a list. If the header is absent, it uses the connection address.

In any 15 minutes, Muninn allows 10 attempts per address and 100 across the server.
A successful login clears the count for that address only. At either limit, Muninn returns
HTTP 429 with `Retry-After`. The total limit can temporarily lock out the owner.

Cloudflare sets `CF-Connecting-IP` for the Worker. The Worker ignores the Node.js header setting.

## Revoke access

- To end the current session, select **Log out**. A session also ends seven days after login.
- To end all sessions, change the password and restart Node.js or update the Worker secret.
- To disconnect an agent, open **API keys** and revoke its key.
- If the owner password leaks, change the password first. Then select **Revoke all keys**
  and create replacement keys for the clients you trust.

See [Access with owner login](../SECURITY.md#access-with-owner-login) for the exceptions
that let previews and one-time secret links work without a session.
