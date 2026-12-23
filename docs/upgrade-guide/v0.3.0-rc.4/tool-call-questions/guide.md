---
kind: upgrade-guide
description: "Permission rules, `PreToolUse` hooks and Auto review decide each tool call together; a `deny` or `ask` pattern that starts with `*` matches a dot at the start."
---

# Rules, hooks and Auto review decide a tool call together

## Change

- A `PreToolUse` hook runs for a call that a permission rule or the command policy asks about, before the approval question. When the hook blocks the call, it is denied with the reason of the hook and no question appears.
- When several of them ask about a call, one approval question holds the text of each. The exception is a `reversible` rule behind Auto review, or behind a hook bridge that loads before the rules: the rule asks first, the other question follows, and the call runs only when both are accepted.
- An approval of a `reversible` rule is remembered for the session only when the call passes every control. It is not remembered when a rejected second question, a denial or a cancellation stops the call, nor when a hook that loads after the rules joins its question.
- In a shared session, a call that a permission rule or a hook asks about runs after the approval when its paths are inside the shared workspace. Before, it was refused even after the approval. A path outside the shared workspace is still refused.
- A `PreToolUse` hook that asks without a reason shows `a PreToolUse hook asks for approval`.
- In `deny` and `ask` rules, a wildcard at the start of a `commandPattern` matches a dot at the start of a command, so `*deploy*` matches `./deploy now`. `allow` rules match as before, and a call never gets a weaker decision than before.

Affected: hooks with effects of their own, clients that match the text of an approval question or expect one per call, shared sessions with `ask` rules or hooks that ask, `deny` and `ask` rules whose `commandPattern` starts with a wildcard, and plugins that return `ask` from `tools/pre-execute`.

## Migration

1. Check that a `PreToolUse` hook with effects, such as a log or a notification, expects a call that the user can still reject.
2. Review the `deny` and `ask` rules whose `commandPattern` starts with `*`, `?` or a bracket. To exempt a script such as `./name`, add an `allow` rule for `./name*` with a lower `priority`.
3. In a plugin that asks from `tools/pre-execute`, call `next()` first and return `askWithLater(own, later)` from `@deepseek-ai/dsh-tools/pipeline`.
