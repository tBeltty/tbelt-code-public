---
kind: upgrade-guide
description: "A remote MCP server that redirects to another origin no longer connects; its entry must name the final URL."
---

# A remote MCP server may redirect only within its own origin

## Change

DSH now uses `@modelcontextprotocol/client` 2.3, which follows a redirect of a Streamable HTTP server only when it stays within the scheme, host and port of the request and keeps the method, or goes from http to https on the same host with default ports. Any other redirect fails the request with an error that names the target. Before, DSH followed redirects to any origin. OAuth requests already refused every redirect and do not change.

Affected: `mcp-client` entries and servers saved in Connectors whose `url` answers with a redirect to another host, scheme or port.

## Migration

1. Set `url` of the affected entry to the address that the error names, after confirming that it belongs to the same service.
2. Reconnect the server and confirm that its tools are listed.
