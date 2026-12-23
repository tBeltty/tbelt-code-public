---
kind: upgrade-guide
description: "Allow for this session covers the real file of a read, the machine and user behind a remote host name, and no browser action through MCP; host targets and transports identify the machine."
---

# Allow for this session covers one file, one machine and no browser action

## Change

These changes apply when a permission rule, a hook or Auto review asks about a call.

- `read`, `read_image`, `glob`, `grep`, `present`, `preview`, `document_render`, `document_convert`, `document_recalculate` and `lsp` compare files by their real path. Before, they compared the path as written, so an answer still applied after a link was pointed at another file.
- On an execution host, an answer covers the machine that the host name reaches at that moment: for SSH, the host name, port, user, host key alias, jump host and proxy command that `ssh -G` gives for the alias. It covers every tool that runs there, `run_code` for its tool calls, and `change_host`. Another destination behind the same alias asks again, and so does the same host after it is registered again. While the destination cannot be resolved, the clients offer only Allow once and Reject.
- With [`dsh-ssh`](../../../../packages/ssh/ssh/README.md), an answer ends with the connection.
- With the Playwright and Chrome DevTools MCP providers, the clients offer only Allow once and Reject for each tool that the server does not mark as read-only, such as `browser_click` and `browser_press_key`. The same click can act on another site where the user is signed in.

Affected: users who allow actions for the session, plugins that give tools a host target with `resolveHost`, execution host transports, filesystem providers for another machine, and tools that call `approveEscalation`.

## Migration

1. In a `ToolHostTarget` that you build, implement `identify(signal)`: return `ctx.execHosts.identity(handle, signal)`, or other text that changes with the machine or the account. Without it, the user can allow one call only.
2. In an `ExecHostTransport` whose destination can change while it is registered, implement `destination(signal)` and set the same text as `destination` of the channel that `open` returns.
3. In a `FileSystem` provider for another machine, override `connection` with text that no other connection has.
4. In a tool that calls `approveEscalation`, pass its scope through `targetScope(ctx, exec, scope)` from `@deepseek-ai/dsh-tools/pipeline`.
5. In a plugin that mounts its own MCP server with `ctx.mcpClientHost.mount`, pass `{ approvedPerCall }` as the second argument when some of its tools act on the state they find.
6. To stop questions about a browser action, add an `allow` rule for its tool.
