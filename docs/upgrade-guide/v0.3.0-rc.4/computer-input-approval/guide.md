---
kind: upgrade-guide
description: "The user approves each system mouse or keyboard input; control of an approved application can be allowed for the session; plugins mark tools with `approvedPerCall`."
---

# Each system mouse or keyboard input needs its own approval

## Change

The system mouse and keyboard act on whatever the screen shows at that moment, so an approval covers one action.

- With `requireSystemInputApproval`, which is the default, each call with `useSystemInput: true` asks. Before, one approval covered the session. The answer that approves is `Allow once`; it was `Allow for this session`. Releasing a key or a mouse button that an approved call pressed does not ask. A refusal still holds for the session.
- When a permission rule, a hook or Auto review asks about a raw `cua` call that controls an approved application without the system mouse or keyboard, an answer for the session covers clicks, text and accessibility actions in that application. Another application asks again, and so does the same one after its consent is withdrawn and given again.
- The clients offer only Allow once and Reject for a raw `cua` call with `useSystemInput: true`; for the release of a key or a mouse button when system input is enabled; on Windows for `scroll`, which always uses the system mouse; for `terminal_signal` and `stagehand_act`; and for the Cua Driver tools that the driver does not mark as read-only, because their arguments do not identify the application reliably.

The consent for an application does not change.

Affected: users who allow system input, programs that send several system inputs, clients that answer the `cua-system-input` question, and plugins that build tools with `createMcpToolDefinition` from `@deepseek-ai/dsh-mcp-client`.

## Migration

1. Prefer window-directed input and accessibility actions, which do not ask for system input. For an unattended run that needs system input, set `requireSystemInputApproval: false` on the native provider.
2. In a client that answers `cua-system-input`, send the `approve` label of the question's `intent` instead of a fixed text.
3. In a plugin that builds a tool with `createMcpToolDefinition`, set `approvedPerCall: true` when the effect depends on the state that the tool finds. A plugin that mounts its own MCP server passes `{ approvedPerCall }`, a function of the listed tool, as the third argument of the client's `apply`.
