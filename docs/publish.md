# Publish artifacts

An artifact is one file with its own link. Use a **project** to group work in the gallery.
Use a **collection** to find related files and revisions through MCP.

## Publish a note with curl

This example uses a [local Docker server](../README.md#start-muninn-with-docker)
without owner login. It sends one MCP tool call. You need curl and a POSIX shell.

```sh
curl -fsS http://localhost:4242/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  --data-binary @- <<'JSON'
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "add_artifact",
    "arguments": {
      "project": "Demo",
      "collection": "Field notes",
      "title": "First note",
      "description": "A test of the local server",
      "mediaType": "text/markdown",
      "content": "# Hello from Muninn"
    }
  }
}
JSON
```

The response contains the artifact ID and URL in `result.content[0].text`.
Open the [gallery](http://localhost:4242) and select **First note**.
You should see the heading **Hello from Muninn**.

## Publish a revision

1. Ask your agent to find the document with `list_artifacts`. Give it the project and collection.
2. Ask it to read the latest version with `get_artifact` and `includeContent: true`.
3. Describe your changes. Ask the agent to publish the complete revision in the same collection.
4. Open the new link to check the changes.

Each call to `add_artifact` creates a file. The first link still opens the original.
If the content has not changed, reuse its link.

## Include an image or PDF

1. Publish the file first. Give it the same project and collection as the document.
2. Copy the exact `url` from the result.
3. Use that URL in the document. Replace the example URLs below with your own.
4. Publish the document.

In Markdown, embed an image and link to a PDF like this.

```md
![Footpath along the river](https://muninn.example.com/a/Abc123DEfg)
[Download the trail map](https://muninn.example.com/a/Hij456KLmn)
```

In Markdown, a relative reference to a file's ID also works, such as `![Footpath](Abc123DEfg)`.
Muninn resolves it against `/a/`, so it loads in the gallery viewer and at the document's own link.

In HTML, use a direct image source. The [HTML sandbox](rendering.md#html) blocks embedded PDFs.

```html
<img src="https://muninn.example.com/a/Abc123DEfg" alt="Footpath along the river">
<a href="https://muninn.example.com/a/Hij456KLmn">Open the trail map</a>
```

## Replace a file without breaking an earlier version

Publish the new image first. Then publish a new document that uses its URL.
Each document keeps the image URL that you gave it.

```mermaid
flowchart LR
    D1["Trail guide, first edition"] -->|embeds| I1["Original photo"]
    D2["Trail guide, second edition"] -->|embeds| I2["New photo"]
    D1 -->|links to| M["Trail map PDF"]
    D2 -->|links to| M
```

Here, both editions use the same PDF. If you delete it, both links break.
Removing one document leaves its image and the PDF in place.
Before you remove a file, check which documents use it.

See the [MCP tool reference](mcp.md) for file types and limits.
For signed images and script restrictions, see [How Muninn displays artifacts](rendering.md).
