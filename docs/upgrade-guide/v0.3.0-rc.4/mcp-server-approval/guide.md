---
kind: upgrade-guide
description: "Allow for this session on an MCP call covers the server and account behind the name; resource providers implement `server()`."
---

# Allow for this session covers one MCP server and account

## Change

An MCP server's name in the settings can reach another server after you edit its entry. When you allow an MCP call for the session, the answer now covers the same arguments in the same directory on the same server:

- For a local server: the same command, arguments, environment and working directory.
- For a remote server: the same URL, headers and OAuth sign-in. Renewing an access token keeps the sign-in; authorizing again replaces it.

Values that come from credentials count too, so a rotated secret asks again. The tools of [browser servers](../session-approval-place/guide.md) that act on a page need an approval each time. This applies to the tools of configured servers and of servers that a plugin mounts, to `load_tools`, and to the three shared resource tools. An answer does not survive a restart of the Host, as before.

A call that a server refused because its session expired is not sent again when the new connection reaches another server or account. It fails with `MCP_SERVER_UNAVAILABLE`, and the model can call the tool again.

Affected: users who allow MCP calls for the session, and plugins that call `mcpResources.register` or `createMcpToolDefinition`.

## Migration

1. In an object that you pass to `mcpResources.register`, implement `server()`: return text that changes with the server or the account and contains no secret, or `undefined` while disconnected. Without text, the user can allow one call only.
2. In a plugin that builds tools with `createMcpToolDefinition` for a server that can change while the tool name stays, pass the same kind of text as `server`.
