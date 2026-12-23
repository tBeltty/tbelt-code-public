---
description: "Pure classifier deciding whether a shell command string is destructive enough to require explicit user confirmation, for maintainers wiring the guard and reviewing its pattern coverage."
kind: "package-reference"
---

# @deepseek-ai/dsh-destructive-command-policy

English

## Summary

Use `isDestructiveCommand(command)` to decide whether a shell command needs explicit user confirmation. It checks every command in the text, on each line and inside branches, loops, functions and substitutions, for `rm -rf` variants, `git push --force`, `git reset --hard`, disk formats, `dd` to a block device, and recursive `chmod`/`chown` on `/`. Text that cannot be separated into commands needs confirmation. This package is pure logic without Cordis wiring: `packages/guard/permission-rules` calls it for any shell call that no explicit rule matches and resolves to `ask`, never `deny`.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

```ts
import { isDestructiveCommand } from '@deepseek-ai/dsh-destructive-command-policy'

const result = isDestructiveCommand('rm -rf /tmp/build')
// { destructive: true, reason: 'rm -rf (recursive + force removal) targeting /tmp/build' }

const safe = isDestructiveCommand('git push origin main')
// { destructive: false }
```

`classifyShellCommand(shell, command)` picks the language from the shell tool's name: `bash` text goes to `isDestructiveCommand`, `pwsh` text to both `isDestructiveCommand` and the PowerShell policy below, and any other shell always needs confirmation.

### Bash

Each command of a `bash` text gets the decision that it would get alone, and the strictest one counts for the text. A reader for Bash ([`src/bash.ts`](src/bash.ts)) lists every command that the text can start: on each line, in each pipeline, compound command and function, and in command and process substitutions, here-documents and arithmetic. Text that it cannot separate with certainty needs confirmation, such as `coproc`, `${name@P}`, an operator split by a line continuation, a quoted substitution inside `"${name:-'…'}"`, and an extended pattern such as `@(a|b)` with a blank in it. A command name or a `dd` target made of backquotes counts by the commands between them, while one made of `$(…)` needs confirmation.

The POSIX grammar of `@yarnpkg/parsers` ([`src/tokenize.ts`](src/tokenize.ts)) also reads the whole text and sets the least that it is held to. Text outside that grammar needs confirmation even when the reader understands it: here-documents, brace lists such as `{a,b}`, `case`, arrays, function definitions, process substitutions and a wildcard right before `)`. The grammar takes a line end as a blank, so `rm -r dist` followed by a line `ls -f` counts as one `rm` with both options.

Two decisions look at more than one command or at a missing value:

- A shell or interpreter that reads its code from a download in the same line, such as `curl … | sh` or `curl … | python3`, needs confirmation ([`src/download.ts`](src/download.ts)).
- `bash -c` with a value that is only known at runtime, such as `bash -c "ls $DIR"`, needs confirmation.

Both are rejected in a session that never asks.

### PowerShell

The text of a `pwsh` call is read twice. The POSIX rules are the floor: a text outside the POSIX grammar, or with a command that those rules refuse, needs confirmation whatever the PowerShell policy says. They apply to the whole text and to each command that the PowerShell reader finds in it. Syntax that only the Bash reader refuses, such as the `select` alias or `$($a.Count)`, does not count for `pwsh`. The PowerShell policy can only add to the floor, and it is reversed: a command runs without confirmation only when it is on a closed list. A line such as `gci | ? { $_.Length -gt 1 }` therefore needs confirmation although each of its commands is on the list. The list holds cmdlets that read, compute or print, plain folder and file creation, and common development programs such as `git`, `node` and `npm`, each with the arguments that still need confirmation. The lists are in [`src/powershell-policy.ts`](src/powershell-policy.ts) and [`src/windows-programs.ts`](src/windows-programs.ts).

A small reader ([`src/powershell.ts`](src/powershell.ts)) finds every command in the text, including those inside script blocks, parentheses and pipelines. A redirection to a file, a method call, a command name that is only known at runtime, or any syntax the reader does not support needs confirmation.

### Commands that start another shell

A command that starts a shell is classified by the command it hands over, in that shell's language: `bash -c`, `powershell -Command` and `cmd /c`, from either side. An encoded command, or one that depends on a runtime value where the text cannot be read, needs confirmation. A POSIX shell running a script file is not inspected when it is started from `bash`.

### Recognized and unknown commands

A verdict that needs confirmation carries `unrecognized: true` when nothing in the command is known to be destructive: it is off the PowerShell list, or it starts a script file or another interpreter whose command is not read. Without that mark the classifier recognized a destructive command or one whose content is hidden. Destructive commands are a recursive or wildcard deletion, a deletion of piped or runtime items, `git push --force`, `git reset --hard` and a disk format. Hidden content is text that cannot be separated into commands, a download that a shell runs, `bash -c` with a runtime value, an encoded command, `Invoke-Expression`, `ForEach-Object` with a member name, `Start-Process` or `Invoke-Command` with a command known only at runtime, and any PowerShell text that the reader does not support, also inside `powershell -Command`.

A session that can ask treats both the same way and asks. A session that never asks, such as one with full access, would reject everything that asks, so [`permission-rules`](../permission-rules/README.md) lets `unrecognized` commands run there and rejects only the others. A `pwsh` line that the POSIX reading refuses never has the mark. A script file, such as `powershell -File build.ps1`, therefore runs with full access. PowerShell text that cannot be read is rejected there, as POSIX text that does not parse is, and an `allow` rule can let a specific command through.

A client that offers to allow a command for the session recognizes the same permission by its reason. The reason of an unlisted program or cmdlet names it, and the reason of a pattern such as `git push --force` names the pattern, so one approval covers its other calls. A line with several commands that need confirmation gives all of their reasons, those of [both readings](#bash) included. `classifyEachCommand` gives the reason of each command separately, for a caller that decides some of them by rules. The reason quotes the whole text, so an approval covers that exact text only, in two cases: the command that needs confirmation runs another one, as `bash -c`, `eval`, `alias`, `sudo`, `ssh`, `npx` and `docker exec` do, or the reason leaves out part of the command, as in ``rm -rf `cat list` ``. When the POSIX reading refuses a `pwsh` line, the reason holds that of both readings and quotes the line, so an approval covers that line only.

### Commands that run their arguments

`sudo`, `doas`, `env`, `nohup`, `time`, `nice`, `timeout`, `xargs`, `find -exec`, `command`, `exec`, `eval` and similar programs are classified by the command they run ([`src/wrappers.ts`](src/wrappers.ts)), so `sudo apt-get install jq` needs no more confirmation than the same command without `sudo`. An option that the wrapper table does not list needs confirmation, because the wrapped command cannot be told apart from the option's value. A path to a program is treated as the program, and the options between `git` and its subcommand are skipped.

### When to choose it

Choose it when a consumer (a `tools/pre-execute` guard, a linter, a pre-flight check) needs a synchronous, dependency-free answer to "does this command string look destructive." Avoid it when the caller needs a complete shell parser — this package deliberately matches common shapes, not arbitrary shell syntax (see [Known Limitations](#known-limitations-and-deferred-work)).

### What you get

`isDestructiveCommand(command: string): { destructive: boolean; reason?: string }`. `reason` is present only when `destructive` is `true` and names the matched pattern class and the offending target, suitable for surfacing directly in a confirmation prompt. Each command of the text is classified independently, so a destructive command after a harmless one is found on the same line, behind a pipe or on a later line. The policy errs toward over-flagging: a false "needs confirmation" costs one prompt, while a false negative is the actual safety failure — for example, `rm -rf ./build` still flags even though the target is nested inside a project directory, and a command name or target argument that depends on an unresolved shell variable or command substitution flags too, since the classifier runs before the command and cannot know what it resolves to.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design philosophy

- **Table-driven patterns over a real shell parse, not a shell parser reimplementation.** `src/classify.ts` holds an ordered array of `{ id, test }` pattern entries; each `test` receives one command invocation's argv tokens (already chain-split and quoting-resolved by `src/tokenize.ts`) and returns a reason string or `undefined`. Adding a pattern class is one appended array entry.
- **AST-driven tokenization.** `src/tokenize.ts` parses the command string with `@yarnpkg/parsers`' `parseShell` and walks the resulting grammar (`ShellLine` → `CommandLine` → `CommandChain` → `Command`) to enumerate every command invocation reachable through `;`, `&`, `&&`, `||`, `|`, `|&`, subshells, and groups. Each argument's parsed segments are rendered into one token, so shell-quoting (`"some dir with spaces"`) tokenizes correctly instead of splitting on internal whitespace.
- **Conservative on variable expansion and command substitution.** Neither this classifier nor its patterns resolve `$NAME`, `${NAME}`, `$(...)`, or `` `...` `` — doing so would mean actually running the substituted command before deciding whether the outer command is safe to run, which defeats the purpose of a pre-execution guard. Instead: a command name built from an expansion is always flagged (it cannot be classified at all), and a target argument in a pattern that already inspects targets (`rm -rf`'s path, `dd`'s `of=`) is flagged the same as a bare path when it contains one. This is a deliberate stance, not an oversight — see [Known Limitations](#known-limitations-and-deferred-work).
- **Order-agnostic flag matching.** `hasFlag` checks both long options (`--recursive`) and single-dash bundles in any letter order (`-rf`, `-fr`, `-Rf`), so `rm -r -f`, `rm -f -r`, and `rm -rf` all classify identically.

### Source map

| File | Role |
|---|---|
| [`src/tokenize.ts`](src/tokenize.ts) | Parses a command string into per-invocation argv tokens via `@yarnpkg/parsers`, resolving chain-splitting and shell-quoting |
| [`src/bash.ts`](src/bash.ts), [`src/bash-word.ts`](src/bash-word.ts) | Read a Bash text into its commands, or refuse it |
| [`src/classify.ts`](src/classify.ts) | The pattern table, the two readings and `isDestructiveCommand` |
| [`src/download.ts`](src/download.ts) | Recognizes a shell or interpreter that runs what the line downloads |
| [`src/nested.ts`](src/nested.ts), [`src/wrappers.ts`](src/wrappers.ts) | Commands that start a shell or run their arguments |
| [`src/verdict.ts`](src/verdict.ts) | Builds and combines verdicts, and recognizes destructive commands in text that is not on the list |
| [`src/index.ts`](src/index.ts) | Package entry point; re-exports the classifiers only (no Cordis wiring) |

</details>

-----

<a id="model-experience"></a>
## Model Experience

None, as this package exposes no Cordis plugin of its own; `packages/guard/permission-rules` registers the prompt-visible tool result its classification produces.

#### KV Cache effect

Nothing here enters a model request, so provider cache reuse is unaffected.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **No Cordis wiring in this package itself** — it exports only a pure function; it does not register a `tools/pre-execute` listener and does not call `ctx.approval` directly. `packages/guard/permission-rules` is the consumer that wires `isDestructiveCommand` into real enforcement from its own listener.
- **Code that a POSIX shell reads from elsewhere is not inspected** — a command that another program produces, such as `base64 -d` feeding `sh`, a script file, and a file that the same line downloads and then runs are not classified. Only a download handed straight to a shell or interpreter needs confirmation. The classifier reads the literal text and does not run or decode any part of it.
- **Commands for another machine or a later time are not read in `bash`** — `ssh host 'rm -rf a'`, `docker exec a rm -rf b` and `trap 'rm -rf a' EXIT` run without confirmation. A `deny` or `ask` rule in [`permission-rules`](../permission-rules/README.md) can cover them. In PowerShell the same construction needs confirmation, because its parts are not on the closed list.
- **The PowerShell list is short by design** — an unlisted program, such as `docker` or a script in the working folder, asks until the user allows it for the session or an `allow` rule in [`permission-rules`](../permission-rules/README.md) lets it through.
- **Shell-quoting and chain-splitting are shell-aware, not textual** — closed by this package's move to `@yarnpkg/parsers`' real POSIX-shell grammar (`src/tokenize.ts`). Quoted arguments tokenize as one field regardless of internal whitespace, and chain-splitting covers every real operator (`;`, `&`, `&&`, `||`, `|`, `|&`) plus subshells and groups, including a pipe on its own — previously a confirmed bug (`echo ok | rm -rf /` went unsplit and unflagged).
- **Variable expansion and command substitution are not resolved, by deliberate design, not by gap** — `rm -rf "$TARGET"`, `dd of=$(cat target)`, and a command name built from `$(...)` all flag as destructive rather than being silently ignored or actually resolved. Resolving them would require running the substituted command (or knowing its output) before deciding whether the outer command is safe, which is a materially different capability than pre-execution classification and would itself execute code before the confirmation gate does its job. The classifier instead treats any command name or already-target-checking pattern's target argument that depends on an unresolved expansion as destructive — a false "needs confirmation" here is preferable to letting a runtime-computed destructive target through unflagged, matching this package's existing over-flagging bias. Expansions elsewhere in a command (an unrelated argument to a non-destructive-pattern command, e.g. `git commit -m "$MESSAGE"`) are not flagged, to avoid drowning every ordinary variable use in confirmation prompts.
- **`git push --force` letter-bundle heuristic is approximate** — `matchGitPushForce` treats any single-dash bundle containing the letter `f` (e.g. a hypothetical `-vf`) as a force flag; real `git push` has no other single-dash flag containing `f`, so this is not currently a false-positive risk, but a future git flag reusing that letter would need this heuristic revisited.
- **A command string that fails to parse as POSIX shell syntax is treated as destructive** — rather than silently passing it through unclassified, `isDestructiveCommand` returns `destructive: true` with a parse-error reason. This is a new behavior this task's AST-based rewrite introduces (the previous whitespace/regex tokenizer could never fail to "parse"), consistent with the package's stated over-flagging bias.

No runtime invariant companion is published because classification is a pure function over one command string, with no owned mutable relationship to diverge.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
