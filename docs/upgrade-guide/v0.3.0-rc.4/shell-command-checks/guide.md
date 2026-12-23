---
kind: upgrade-guide
description: "Each command of a `bash` text is checked as if it ran alone; text that cannot be separated, `curl … | sh` and `bash -c` with a variable need approval."
---

# Each command of a `bash` text is checked alone

## Change

The decision for a `bash` call is the strictest one among its commands, on every line and inside branches, loops and substitutions. A command that ran without approval alone still does, unless another command of the same text prevents it. A session that can ask now also asks for these, and a session whose approval policy is `never`, such as one with full access, rejects them:

- text that cannot be separated into commands, such as `coproc` and `${name@P}`
- a shell or interpreter that runs a download of the same line, such as `curl … | sh` or `curl … | python3`
- `bash -c`, `sh -c` and similar shells with a value that is only known at runtime, such as `bash -c "ls $DIR"`

A `deny` or `ask` rule with a `commandPattern` now matches each of those commands too, and an `allow` rule needs every command of the text to match. [The policy](../../../../packages/guard/destructive-command-policy/README.md#bash) has the details.

The approval question gives the reason of every command that needs approval, whether a rule or the policy asks, and names the `commandPattern` of a rule that has no `description`. Allowing a line for the session covers other lines with the same reasons. In PowerShell, the question about a line that cannot be checked quotes that line, so each one asks for its own approval, also under a wide `ask` rule such as `*`.

Allowing a command for the session covers that exact text only when the command runs another one, such as `bash -c`, `sudo` or `ssh`, and when it contains a substitution that the question leaves out.

Affected: automation with approval policy `never`, rules with a `commandPattern`, and clients that match the text of an approval question.

## Migration

1. Pass a runtime value to `bash -c` as an argument, for example `bash -c 'ls "$1"' _ "$DIR"`, or run the command without `bash -c`.
2. Download a script to a file, review it and run the file, or add an `allow` rule for the exact line.
3. Run the automation once and confirm that its session has no `permission/decision` event with outcome `ask` for an expected command.
