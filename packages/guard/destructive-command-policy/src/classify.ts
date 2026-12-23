/**
 * Pure, unit-testable classifier for shell command strings that should pause
 * for explicit user confirmation before running. No Cordis wiring lives here —
 * `tools/pre-execute` integration is a separate task (P3-T2) so classification
 * correctness can be reviewed and tested in isolation from plumbing.
 *
 * Every text is read twice, and the stricter verdict counts. `./bash.ts` lists
 * each command that Bash can start and refuses what it cannot separate.
 * `./tokenize.ts` splits the text with `@yarnpkg/parsers`' POSIX-shell grammar
 * and sets the least that a text is held to.
 *
 * @module @deepseek-ai/dsh-destructive-command-policy
 */

import { readBash } from './bash.ts'
import { runsDownload } from './download.ts'
import { classifyNested, programName } from './nested.ts'
import {
  classifyFileWrite, classifyPowerShell, classifyPowerShellCommand, classifyWindowsProgram, rebuiltCommand,
} from './powershell-policy.ts'
import { readPowerShell } from './powershell.ts'
import type { ShellToken } from './tokenize.ts'
import { tokenizeShellLine } from './tokenize.ts'
import type {
  BashCommand, ClassifiedCommand, DestructiveClassification, PowerShellCommand, ShellClassifiers, Verdict,
} from './types.ts'
import { finished, hidden, HARMLESS, needsApproval, quoting, strictest, wrapped } from './verdict.ts'
import { wrappedCommands } from './wrappers.ts'

/**
 * One named pattern class. `test` receives one command invocation's tokens
 * and returns a match reason, or `undefined` when the pattern does not apply.
 * Patterns are evaluated in order; the first match wins.
 */
interface DestructivePattern {
  /** Short identifier for the pattern class, useful in test names and logs. */
  id: string
  /** Returns a reason string on match, `undefined` otherwise. */
  test: (tokens: ShellToken[]) => string | undefined
}

/** True when `token` looks like an `rm`/`chmod`/`chown` flag bundle, e.g. `-rf`, `-r`, `-f`, `--recursive`. */
function isFlagToken(token: ShellToken): boolean {
  return token.text.startsWith('-')
}

/** True when a token holds a value that only exists when the command runs, other than the output of backquotes. */
function isComputed(token: ShellToken): boolean {
  return token.hasExpansion && token.backquoted !== true
}

/**
 * True when any flag token requests `longName` (`--recursive`) or bundles
 * `shortLetter` into a single-dash cluster (`-r`, `-rf`, `-fr`, `-Rf`, ...).
 * Handles either argument order since `rm -r -f`, `rm -f -r`, `rm -rf`, and
 * `rm -fr` are all equivalent invocations an LLM might emit.
 */
function hasFlag(flagTokens: ShellToken[], shortLetter: string, longName: string): boolean {
  return flagTokens.some((t) => {
    if (t.text.startsWith('--')) return t.text === `--${longName}`
    return t.text.slice(1).toLowerCase().includes(shortLetter)
  })
}

/**
 * Matches `rm` invocations combining recursive + force removal (`-rf`, `-fr`,
 * `-r -f`, `-f -r`, `--recursive --force`, and combined single-dash bundles in
 * either order) with any target. A path nested inside a project, a wildcard
 * and a target computed at runtime (`rm -rf "$TARGET"`) all count: the
 * classifier cannot rule out danger, so it over-flags.
 */
function matchRmRecursiveForce(tokens: ShellToken[]): string | undefined {
  if (tokens[0]?.text !== 'rm') return undefined

  const rest = tokens.slice(1)
  const flagTokens = rest.filter(isFlagToken)
  const pathTokens = rest.filter(t => !isFlagToken(t))

  const hasRecursive = hasFlag(flagTokens, 'r', 'recursive')
  const hasForce = hasFlag(flagTokens, 'f', 'force')
  if (!hasRecursive || !hasForce) return undefined
  if (pathTokens.length === 0) return undefined

  return `rm -rf (recursive + force removal) targeting ${pathTokens.map(t => t.text).join(', ')}`
}

/** Matches `git push` with `--force`/`-f`, but NOT a plain `git push` (a common false-positive risk). */
function matchGitPushForce(tokens: ShellToken[]): string | undefined {
  if (tokens[0]?.text !== 'git' || tokens[1]?.text !== 'push') return undefined
  const rest = tokens.slice(2)
  const forced = rest.some((t) => {
    if (t.text === '--force' || t.text === '--force-with-lease') return true
    // Single-dash bundle containing `f`, e.g. `-f`, `-vf`. Long options other
    // than the two above (`--force-if-includes`, etc.) are not force flags.
    return t.text.startsWith('-') && !t.text.startsWith('--') && t.text.slice(1).includes('f')
  })
  if (!forced) return undefined
  return 'git push --force / -f rewrites remote history'
}

/** Matches `git reset --hard`, which discards uncommitted working-tree changes. */
function matchGitResetHard(tokens: ShellToken[]): string | undefined {
  if (tokens[0]?.text !== 'git' || tokens[1]?.text !== 'reset') return undefined
  if (!tokens.slice(2).some(t => t.text === '--hard')) return undefined
  return 'git reset --hard discards uncommitted working-tree changes'
}

/** Matches disk-format commands: `mkfs*`, `diskutil eraseDisk`, and Windows `format`. */
function matchDiskFormat(tokens: ShellToken[]): string | undefined {
  const first = tokens[0]?.text
  const second = tokens[1]?.text
  if (first && /^mkfs(\.\w+)?$/.test(first)) return `${first} formats a filesystem, destroying existing data`
  if (first === 'diskutil' && second === 'eraseDisk') return 'diskutil eraseDisk erases an entire disk'
  if (first && /^format$/i.test(first)) return 'format (Windows) reinitializes a volume, destroying existing data'
  return undefined
}

/**
 * Matches `dd` writing to a block device (`of=/dev/*`), or writing to a
 * destination computed via unresolved variable expansion or command
 * substitution (`dd of=$DEV`, `dd of=$(cat target)`) — the classifier cannot
 * confirm that resolves to a regular file, so it does not get to assume so.
 */
function matchDdToBlockDevice(tokens: ShellToken[]): string | undefined {
  if (tokens[0]?.text !== 'dd') return undefined
  const ofArg = tokens.find(t => t.text.startsWith('of='))
  if (!ofArg) return undefined
  const target = ofArg.text.slice('of='.length)
  if (isComputed(ofArg)) return `dd writing to a destination computed at runtime (${target}); cannot confirm it is not a block device`
  if (!target.startsWith('/dev/')) return undefined
  return `dd writing directly to block device ${target}`
}

/** Matches recursive `chmod`/`chown` targeting `/` (root filesystem). */
function matchRecursiveChmodChownRoot(tokens: ShellToken[]): string | undefined {
  const first = tokens[0]?.text
  if (first !== 'chmod' && first !== 'chown') return undefined
  const rest = tokens.slice(1)
  const flagTokens = rest.filter(isFlagToken)
  const hasRecursive = hasFlag(flagTokens, 'r', 'recursive')
  if (!hasRecursive) return undefined
  const nonFlagTokens = rest.filter(t => !isFlagToken(t))
  // For chmod the mode is the first non-flag token, the path(s) follow; for
  // chown the owner:group is first, the path(s) follow. Either way, a bare
  // `/` target anywhere after the first non-flag token is the dangerous case.
  const targets = nonFlagTokens.slice(1)
  if (!targets.some(t => t.text === '/')) return undefined
  return `recursive ${first} targeting / (root filesystem)`
}

/**
 * Table-driven pattern list, evaluated in order. Kept as an ordered array
 * (not a map) so pattern precedence is explicit and new classes are a single
 * appended entry.
 */
const PATTERNS: DestructivePattern[] = [
  { id: 'rm-recursive-force', test: matchRmRecursiveForce },
  { id: 'git-push-force', test: matchGitPushForce },
  { id: 'git-reset-hard', test: matchGitResetHard },
  { id: 'disk-format', test: matchDiskFormat },
  { id: 'dd-block-device', test: matchDdToBlockDevice },
  { id: 'chmod-chown-root-recursive', test: matchRecursiveChmodChownRoot },
]

/**
 * Classifies a shell command string as destructive-requires-confirmation or
 * not. Matches realistic command shapes an LLM would actually emit
 * (`rm -rf` variants, `git push --force`, `git reset --hard`, disk-format
 * commands, `dd` to a block device, recursive `chmod`/`chown` on `/`) — see
 * the package README's "Known Limitations" section for what is deliberately
 * not covered.
 *
 * Every command of the text is classified as if it stood alone: on each line,
 * in each branch, loop and function, and in each substitution. The strictest
 * verdict counts. A text that cannot be separated into commands is treated as
 * destructive. A command name or a pattern's target argument that depends on
 * unresolved variable expansion or command substitution is treated as
 * destructive too: this classifier runs before the command does, so it cannot
 * resolve `$(...)`, `` `...` ``, or `$NAME` to know what they become, and a
 * false "needs confirmation" is preferable to letting a computed destructive
 * target through unflagged.
 *
 * A command that starts another shell is classified by the command it hands
 * over, in that shell's language, and code that a runtime value completes is
 * destructive. A command that runs its arguments, such as `sudo`, `env`,
 * `xargs` or `find -exec`, is classified by those arguments. A shell or
 * interpreter that runs what the same line downloads is destructive.
 *
 * Errs toward over-flagging: a false "needs confirmation" costs one prompt, a
 * false negative is the actual safety failure.
 * @param command - the raw shell command string as the model would emit it.
 * @returns `destructive: true` with a `reason` naming the matched pattern, or `destructive: false`. `unrecognized`
 *   marks a wrapper, script file or nested shell other than PowerShell whose command cannot be read and shows no known
 *   destructive command.
 */
export function isDestructiveCommand(command: string): DestructiveClassification {
  return finished(createClassifiers().posix(command), command)
}

/** Classify a POSIX shell text by both of its readings, with the reasons of both. */
function classifyPosixText(command: string, shells: ShellClassifiers): Verdict {
  const split = splitCommands(command)
  const commands = readBash(command)
  if (commands === undefined) {
    const verdict = unparsed(command, split.cause ?? 'it cannot be separated into commands')
    return strictest([verdict, classifySplit(split, command, shells)])
  }
  const verdicts = commands.map(entry => classifyInvocation(entry.words, shells))
  const refused = commands.filter((_, index) => isRecognized(verdicts[index] as Verdict)).map(entry => texts(entry.words))
  // The grammar takes a line end as a blank and a comment as words. A refused command that only gains such words is the
  // same command, and its reason is already there.
  const rest = split.commands?.filter((tokens) => {
    const words = texts(tokens)
    return !refused.some(known => known.every((word, index) => word === words[index]))
  })
  return strictest([
    ...verdicts,
    ...commands.map(entry => classifyDownload(entry, command)),
    classifySplit(rest === undefined ? split : { commands: rest }, command, shells),
  ])
}

/** The words of a command, with a line end or another blank inside a token taken as the end of a word. */
function texts(tokens: readonly ShellToken[]): string[] {
  return tokens.flatMap(token => token.text.split(/\s+/)).filter(word => word !== '')
}

/** Whether a verdict asks about a destructive command or hidden content, not only about an unknown command. */
function isRecognized(verdict: Verdict): boolean {
  return verdict.destructive && verdict.unrecognized !== true
}

/** Classify a command of a text by whether it runs what the text downloads. */
function classifyDownload(entry: BashCommand, command: string): Verdict {
  return runsDownload(entry) ? wrapped(hidden('the line runs what it downloads', command.trim())) : HARMLESS
}

/** Verdict for a text that a reading cannot decompose into commands. */
function unparsed(command: string, cause: string): Verdict {
  return hidden(`command could not be parsed as shell syntax (${cause}); treated as destructive out of caution`, command.trim())
}

/** The commands that the POSIX grammar splits a text into, or why the text is outside it. */
type SplitText =
  | { readonly commands: readonly (readonly ShellToken[])[]; readonly cause?: undefined }
  | { readonly commands?: undefined; readonly cause: string }

function splitCommands(command: string): SplitText {
  const text = command.trim()
  if (text === '') return { commands: [] }
  try {
    return { commands: tokenizeShellLine(text) }
  } catch (syntaxError: unknown) {
    /* v8 ignore next -- the parser throws only Error values */
    const message = syntaxError instanceof Error ? syntaxError.message : String(syntaxError)
    return { cause: message.split('\n', 1).join('') }
  }
}

/**
 * Classify a text by its commands in the POSIX grammar. The grammar covers less than Bash; a text outside it needs
 * confirmation even when `readBash` reads it.
 */
function classifySplit(split: SplitText, command: string, shells: ShellClassifiers): Verdict {
  if (split.commands === undefined) return unparsed(command, split.cause)
  return strictest(split.commands.map(tokens => classifyInvocation(tokens, shells)))
}

/** Classify one command invocation, looking through wrappers and nested shells. */
function classifyInvocation(tokens: readonly ShellToken[], shells: ShellClassifiers): Verdict {
  const [name, ...args] = tokens
  if (name === undefined) return HARMLESS
  if (isComputed(name)) {
    const reason = `command name (${name.text}) is computed via unresolved variable expansion or command substitution; cannot classify safely`
    return { destructive: true, reason }
  }
  const program = programName(name.text)
  // The patterns name programs, so a path to one is reduced to its name.
  const invocation = withoutGitOptions([{ ...name, text: program }, ...args])
  for (const pattern of PATTERNS) {
    const reason = pattern.test(invocation)
    if (reason) return { destructive: true, reason }
  }
  if (program === 'eval') return wrapped(shells.posix(args.map(token => token.text).join(' ')))
  const nested = classifyNested(name.text, args, shells)
  if (nested !== undefined) return nested
  const inner = wrappedCommands(tokens)
  if (inner === undefined) {
    const text = tokens.map(token => token.text).join(' ')
    return wrapped(needsApproval(`${program} is called with an option that hides the command it runs`, text))
  }
  return wrapped(strictest(inner.map(words => classifyInvocation(words, shells))))
}

/** Drop the options between `git` and its subcommand, such as `-C <path>` and `--no-pager`. */
function withoutGitOptions(tokens: ShellToken[]): ShellToken[] {
  if (tokens[0]?.text !== 'git') return tokens
  let index = 1
  while (tokens[index]?.text.startsWith('-') === true) {
    index += /^(?:-[Cc]|--(?:git-dir|work-tree|namespace|exec-path|config-env))$/.test((tokens[index] as ShellToken).text) ? 2 : 1
  }
  return [tokens[0], ...tokens.slice(index)]
}

/**
 * Create the classifiers for one text and the texts that its commands hand to a shell. Both readings find most of
 * those texts, so each is classified once.
 */
function createClassifiers(): ShellClassifiers {
  const verdicts = new Map<string, Verdict>()
  const shells: ShellClassifiers = {
    posix: (command) => {
      const verdict = verdicts.get(command) ?? classifyPosixText(command, shells)
      verdicts.set(command, verdict)
      return verdict
    },
    powershell: command => classifyPowerShell(command, shells),
    windowsProgram: classifyWindowsProgram,
  }
  return shells
}

/**
 * Classify a POSIX shell text by the POSIX grammar alone, which takes a line end as a blank. This is the least that
 * {@link isDestructiveCommand} holds the text to.
 * @param command - the raw shell command string.
 * @returns the classification; a text outside the grammar is destructive.
 */
export function classifyByPosixGrammar(command: string): DestructiveClassification {
  const shells: ShellClassifiers = {
    posix: text => classifySplit(splitCommands(text), text, shells),
    powershell: text => classifyPowerShell(text, shells),
    windowsProgram: classifyWindowsProgram,
    grammarOnly: true,
  }
  return finished(shells.posix(command), command)
}

/**
 * Classify the text of a PowerShell tool. The POSIX rules are the floor, for the whole text and for each command in it:
 * text that they refuse is refused, and the PowerShell policy can only add to that. The reason then holds both and
 * quotes the command, because a client remembers an approval by it.
 */
function classifyPowerShellTool(command: string): DestructiveClassification {
  const shells = createClassifiers()
  // `readBash` would misread `$(…)` around a value and the backquote, so PowerShell's own reader separates the commands.
  const commands = readPowerShell(command)?.commands ?? []
  return withPosixFloor(shells.powershell(command), [
    classifySplit(splitCommands(command), command, shells),
    ...commands.length < 2 ? [] : commands.map(entry => classifyInvocation(invocationOf(entry), shells)),
    ...(readBash(command) ?? []).map(entry => classifyDownload(entry, command)),
  ], command)
}

/** Words of a PowerShell command, its name first. */
function invocationOf({ name, args }: PowerShellCommand): ShellToken[] {
  return [{ text: name, hasExpansion: false }, ...args]
}

/** Combine the verdict of the PowerShell policy with those of the POSIX rules for the same text. */
function withPosixFloor(policy: Verdict, rules: readonly Verdict[], command: string): DestructiveClassification {
  const posix = finished(strictest(rules), command)
  const verdict = finished(policy, command)
  if (!posix.destructive || (posix.unrecognized === true && !verdict.destructive)) return verdict
  // The quoted text stands for what the POSIX rules only do not know.
  return quoting(posix.unrecognized === true ? verdict : strictest([verdict, posix]), command)
}

/**
 * Classify each command of a text as if it stood alone, for a caller that decides some of them by other means.
 * @param shell - `bash` or `pwsh`.
 * @param command - the raw command text.
 * @returns one entry per command, and one per PowerShell expression that writes a file; `undefined` for a text that
 *   cannot be separated.
 */
export function classifyEachCommand(shell: string, command: string): readonly ClassifiedCommand[] | undefined {
  const shells = createClassifiers()
  if (shell !== 'pwsh') {
    return readBash(command)?.map((entry) => {
      const download = classifyDownload(entry, command)
      return {
        source: entry.source,
        written: entry.words.map(token => token.text).join(' '),
        classification: finished(strictest([shells.posix(entry.source), download]), command),
        asks: strictest([classifyInvocation(entry.words, shells), download]).destructive,
      }
    })
  }
  const line = readPowerShell(command)
  if (line === undefined) return undefined
  return [
    ...line.commands.map((entry) => {
      const policy = strictest([...entry.writesFile ? [classifyFileWrite(command)] : [], classifyPowerShellCommand(entry, shells)])
      const invocation = classifyInvocation(invocationOf(entry), shells)
      const split = classifySplit(splitCommands(entry.source), entry.source, shells)
      return {
        source: entry.source,
        ...rebuiltCommand(entry),
        classification: withPosixFloor(policy, [split, invocation], command),
        asks: policy.destructive || invocation.destructive,
      }
    }),
    ...line.writingExpressions.map(source => (
      { source, written: source, classification: finished(classifyFileWrite(command), command), asks: true }
    )),
  ]
}

/**
 * Classify the command of a shell-executing tool in the language that tool runs.
 * @param shell - registry name of the tool, which names its language: `bash` or `pwsh`.
 * @param command - the raw command text.
 * @returns the classification; a language without a classifier always needs approval.
 */
export function classifyShellCommand(shell: string, command: string): DestructiveClassification {
  if (shell === 'bash') return isDestructiveCommand(command)
  if (shell === 'pwsh') return classifyPowerShellTool(command)
  return { destructive: true, reason: `commands for ${shell} cannot be checked before they run` }
}
