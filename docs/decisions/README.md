# Architecture decisions

Each architecture decision record (ADR) explains a choice and the alternatives.
For current setup instructions, use the [documentation index](../README.md).

An **accepted** decision binds the implementation. To change it, write a new record
that supersedes it. A **proposed** decision can still change. **Superseded** and
**deprecated** records preserve history and no longer bind the code.

## Access and security

| Record | Status | What it explains |
| --- | --- | --- |
| [0001 · Owner login](0001-opt-in-owner-auth.md) | accepted | Why Node.js starts without login and how the owner enables it |
| [0005 · Login limits](0005-per-client-login-limit.md) | accepted | Why Muninn limits both individual addresses and total attempts |
| [0006 · HTML sandbox](0006-html-artifact-sandbox.md) | accepted | How scripts and dialogs work without access to the app's storage |
| [0008 · One-time secrets](0008-one-time-secrets.md) | accepted | How the owner and agent transfer secrets without sending the contents through MCP |

## Links and previews

| Record | Status | What it explains |
| --- | --- | --- |
| [0002 · Signed URLs](0002-signed-artifact-urls.md) | accepted | How the preview renderer reads one artifact without a session |
| [0003 · Embedded files](0003-signed-embed-urls.md) | accepted | Why each view gets fresh signatures for embedded files |
| [0004 · Hourly signing keys](0004-hourly-url-signing-keys.md) | accepted | How processes share signing keys and limit their lifetime |
| [0010 · Mermaid previews](0010-thumbnail-mermaid-renderer.md) | accepted | Why Node.js draws diagrams in a second browser with no network access |

## Deployment

| Record | Status | What it explains |
| --- | --- | --- |
| [0007 · Rename to Muninn](0007-rename-to-muninn.md) | accepted | Why old environment variables stop startup while existing volume names still work |
| [0009 · Cloudflare Workers](0009-cloudflare-workers-profile.md) | accepted | How two entry points share one app and why the Worker requires a password |
