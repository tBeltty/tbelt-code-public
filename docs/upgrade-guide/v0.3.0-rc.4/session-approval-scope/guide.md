---
kind: upgrade-guide
description: "Allow for this session covers the same command in the same directory, or the same operation on the same file; approval clients key it by `sessionGrant`, and tools can declare `approvalScope`."
---

# Allow for this session covers one command in one directory

## Change

The GUI and the terminal client remembered an answer for the session by the tool and the reason. They now remember what the question is about:

- `bash` and `pwsh`: the same text in the same directory. `run_code`: the same, on a runtime that retains no variables.
- `write` and `edit`: the same tool on the same file, whatever content it writes. `search_replace` and `str_replace_editor`: the same, and the editor also compares its `command`. `apply_patch`: the same patch on the same files.
- Other tools: the same arguments in the same directory, for a read [the same file](../session-approval-place/guide.md), and for MCP [the same server](../mcp-server-approval/guide.md). `plugin_manager`: the same arguments.

The reason counts too, so an escalation with another `justification` asks again. Directories and files are compared by their real path, and those of a call on an execution host by the path there. This applies to calls that leave the sandbox and to an `ask` rule, the command policy, a `PreToolUse` hook or Auto review.

- This also applies when only the command policy asks: `rm -rf build`, `git push --force`, `git reset --hard`, `mkfs`, and in PowerShell a program or cmdlet named by the question, ask again for another command text or directory. It replaces what the [shell command checks guide](../shell-command-checks/guide.md) says about lines with the same reasons.
- The clients offer only Allow once and Reject when the directory is unknown, as in a persistent shell, or when the same text can act on another state: `terminal_send`, [system input](../computer-input-approval/guide.md), and `run_code` on a runtime that retains variables, which is the default (`persistent-in-memory`).
- A `reversible` permission rule follows the same limits.
- For a call on an execution host, the app reads the directory or file there before it asks.

Affected: users who allow actions for the session, approval clients that keep session answers, plugins that call `approveEscalation` from `@deepseek-ai/dsh-sandbox`, tools whose arguments contain text that does not change their effect, and code that reads `approvalScopeKey` or calls `approvalKeyChoice`.

## Migration

1. In an approval client, key a session answer by the tool and `sessionGrant` of `approval/request`, and offer it only when the request has one. `approvalScopeKey` returns null without it, and `approvalKeyChoice(key, session)` takes whether the answer is offered.
2. Pass `scope` to `approveEscalation`: text that names the action and its place, or `undefined` to allow one call only.
3. In a tool, declare `approvalScope(args, exec)` when equal actions can have different arguments, such as a description. Return `undefined` when the place of the action is unknown or when its effect depends on state kept between calls.
4. To stop questions about a command for good, add an `allow` rule for it instead of allowing it in each session.
