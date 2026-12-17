# Publish a large HTML page from a file

For pages over about 20 KB, a script keeps the HTML out of the conversation.
Use Bash, curl, and jq. The endpoint accepts a single MCP call and returns JSON.

1. Save the HTML as `page.html` in the working directory.
2. Set `MUNINN_MCP_URL` to the registered endpoint, including `/mcp`.
3. If owner login is on, supply `MUNINN_API_KEY` through the environment.
4. Replace the title, description, project, and collection below with the artifact's metadata.
5. Run the script.

```bash
set -o pipefail
jq -n --rawfile content page.html \
  '{jsonrpc: "2.0", id: 1, method: "tools/call", params: {name: "add_artifact", arguments: {
     title: "Q3 Migration Plan", description: "Phases, owners, and open questions",
     project: "my-project", collection: "Migration plans", mediaType: "text/html", content: $content}}}' |
curl -sS "$MUNINN_MCP_URL" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -H @<(printf '%s\n' "${MUNINN_API_KEY:+Authorization: Bearer $MUNINN_API_KEY}") \
  --data-binary @- |
jq -Rrs '. as $body | (try fromjson catch error($body)) |
         if .error then error(.error.message)
         elif .result.isError then error(.result.content[0].text)
         else .result.content[0].text | fromjson | .url end'
```

The script reads the authorization header through Bash process substitution.
It keeps the key out of the command arguments. On success, it prints the artifact URL.
On failure, it prints the error and exits with a nonzero status.

The file limit is 10 MiB. The JSON request must fit within 16 MiB.

[Return to the artifact skill](../SKILL.md)
