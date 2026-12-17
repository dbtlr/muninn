# Connect an agent

Muninn uses MCP over streamable HTTP. The default Docker endpoint is
<http://localhost:4242/mcp>. For a different server, replace the base URL in the commands below.
Keep the `/mcp` path. For remote access, use HTTPS.

Choose the section that matches your server. Run only the command for your client.

## Local Docker server without login

Use these commands only on a trusted network or on the same computer as Muninn.

### Codex

```sh
codex mcp add muninn --url http://localhost:4242/mcp
```

### Claude Code

```sh
claude mcp add --transport http --scope user muninn http://localhost:4242/mcp
```

## Server with owner login

[Create an API key](owner-login.md#create-an-api-key) for your client.
Set `MUNINN_API_KEY` in the environment that starts the client. Keep the value out of shell
history and configuration files. The commands below store the variable name.

### Codex with an API key

```sh
codex mcp add muninn --url https://muninn.example.com/mcp \
  --bearer-token-env-var MUNINN_API_KEY
```

### Claude Code with an API key

Keep the single quotes. They let Claude Code expand the variable when it connects.

```sh
claude mcp add --transport http --scope user muninn https://muninn.example.com/mcp \
  --header 'Authorization: Bearer ${MUNINN_API_KEY}'
```

## Check the connection

Start a new client session. Ask the agent to list the artifacts in Muninn.
An empty list is a valid result on a new server.

If the request fails, [check the endpoint, key, and origin](troubleshooting.md#the-agent-cannot-connect).
Otherwise, [publish your first artifact](../README.md#publish-your-first-artifact).

## Install the optional artifact skill

The [artifact skill](../skills/artifact/SKILL.md) gives the agent templates and instructions
for revisions, embedded files, and secrets. The MCP tools work without it.

From the repository root, create a link for your client. Keep the checkout in place while
you use the link. If a skill named `artifact` already exists, check it before you continue.

**Codex**

```sh
mkdir -p ~/.agents/skills
ln -s "$PWD/skills/artifact" ~/.agents/skills/artifact
```

**Claude Code**

```sh
mkdir -p ~/.claude/skills
ln -s "$PWD/skills/artifact" ~/.claude/skills/artifact
```

Restart the client to load the skill.
