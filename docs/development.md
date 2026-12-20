# Run Muninn from source

## Install dependencies

Use Node.js 26 or later and pnpm 11. The [package manifest](../package.json) pins the
pnpm version. If you use mise, [`mise.toml`](../mise.toml) selects Node.js 26 for this
checkout. Run commands from the repository root.

If you already have pnpm 11, skip to the dependency install. Otherwise, choose one setup method.

If you have Corepack, enable pnpm.

```sh
corepack enable
```

If you do not have Corepack, use npm to install the version pinned in this checkout.
Run this command in a POSIX shell from the repository root.

```sh
npm install --global "$(node -p 'require("./package.json").packageManager.split("+")[0]')"
```

Install the versions in the lockfile.

```sh
pnpm install --frozen-lockfile
```

## Start the development server

The server has no login by default. Use a trusted network. The direct Node.js server
can listen on interfaces other than loopback.

```sh
pnpm dev
```

Wait for the server and the first asset build. Open <http://localhost:4243>.
The server and asset build watch for file changes. Press **Ctrl+C** to stop them.

The development server uses `.env.development` and its own [data paths](configuration.md#direct-nodejs-storage-and-previews).
The defaults let it run alongside Docker. To test Cloudflare locally, follow the
[Worker guide](cloudflare.md#test-locally).

## Run the built server

If the development server uses the same port, stop it first. Check `.env` for Docker
settings that could change the port, public URL, or password.

```sh
pnpm build
pnpm start
```

The start script runs `dist/server.js`. It reads `.env` and defaults to development storage.
Docker mount names do not change these paths.

## Run the checks

```sh
pnpm fmt
pnpm lint
pnpm test
pnpm build
pnpm worker:check
```

The formatter checks files without writing them. The lint step also checks types.
The build prepares the Node.js server and browser assets. The Worker check builds a bundle
without deploying it. It rejects Node-only dependencies such as `node:sqlite`.
Only `@cloudflare/playwright` can use the Worker's `fs` and `fs/promises` compatibility layer in this bundle.

Vitest runs two projects. The `node` project tests Node.js. The `workers` project runs
`*.workers.test.ts` files in workerd. Miniflare supplies local D1 and R2 bindings.
Both projects run the same storage contract tests. You need no Cloudflare account.

For preview tests, install Chromium or Chrome. If the automatic search cannot find it,
set `MUNINN_CHROMIUM_PATH` to the executable.

For Docker changes, also check Docker and build the image.

```sh
pnpm docker:check
pnpm docker:build
```

See [Contributing](../CONTRIBUTING.md) for the pull request process.
