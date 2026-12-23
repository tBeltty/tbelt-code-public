/** Classification of a command that starts another command interpreter. */

import type { ShellToken } from './tokenize.ts'
import type { ShellClassifiers, Verdict } from './types.ts'
import { hidden, HARMLESS, needsApproval, strictest, wrapped } from './verdict.ts'

const POSIX_SHELLS: ReadonlySet<string> = new Set(['sh', 'bash', 'dash', 'zsh', 'ksh'])
/** Shells for which `[[` and `((` are no keywords: they start a command named `[[` and nested subshells. */
const PLAIN_SHELLS: ReadonlySet<string> = new Set(['sh', 'dash'])
const POWERSHELLS: ReadonlySet<string> = new Set(['powershell', 'pwsh'])
/** Interpreters whose input this package does not read. */
const UNREAD_INTERPRETERS: ReadonlySet<string> = new Set(['wsl', 'wscript', 'cscript', 'mshta'])

/** POSIX shell long options that change neither the command nor where it comes from. */
const POSIX_SWITCHES: ReadonlySet<string> = new Set(['--login', '--norc', '--noprofile', '--posix'])
/** PowerShell switches that change neither the command nor where it comes from. */
const POWERSHELL_SWITCHES: ReadonlySet<string> = new Set(['-noprofile', '-nop', '-nologo', '-noninteractive', '-noni'])
const POWERSHELL_POLICY: ReadonlySet<string> = new Set(['-executionpolicy', '-ep', '-ex'])
/** PowerShell arguments that only print information about the program. */
const POWERSHELL_INFORMATION = /^--?(?:version|v|help|h|\?)$/i

/** `cmd` built-ins that only print or change the directory of that `cmd` process. */
const CMD_BUILT_INS: ReadonlySet<string> = new Set(['dir', 'type', 'echo', 'ver', 'vol', 'cd', 'chdir'])

/**
 * Reduce a program name to its lowercase base name without the `.exe` suffix.
 * @param name - program name or path, with either separator.
 * @returns the base name.
 */
export function programName(name: string): string {
  return name.slice(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1).toLowerCase().replace(/\.exe$/, '')
}

/**
 * Whether a program name starts PowerShell.
 * @param name - program name or path.
 * @returns `true` for Windows PowerShell and PowerShell 7.
 */
export function isPowerShell(name: string): boolean {
  return POWERSHELLS.has(programName(name))
}

function unread(name: string, args: readonly ShellToken[], verdict = needsApproval): Verdict {
  const text = [name, ...args.map(token => token.text)].join(' ')
  return verdict(`the command that ${name} would run cannot be read before it runs`, text)
}

/** Join interpreter arguments into its command text, or `undefined` when a value is only known at runtime. */
function literalText(tokens: readonly ShellToken[]): string | undefined {
  if (tokens.length === 0 || tokens.some(token => token.hasExpansion)) return undefined
  return tokens.map(token => token.text).join(' ')
}

/** Where a POSIX shell takes its commands from: a word, a script file, its input, or an option that is not known. */
export type ShellSource =
  | { readonly kind: 'command' | 'script'; readonly word: ShellToken }
  | { readonly kind: 'input' | 'unread' }

/**
 * Find what a POSIX shell runs. The options of `-c` can follow it, and its command is the first word after them.
 * @param args - arguments of the shell.
 * @returns the source of its commands.
 */
export function shellSource(args: readonly ShellToken[]): ShellSource {
  let command = false
  let input = false
  let index = 0
  for (; index < args.length; index++) {
    const { text } = args[index] as ShellToken
    if (/^[-+][a-z]+$/i.test(text)) {
      command ||= text.includes('c')
      input ||= text.includes('s')
      // Each `o` names an option in a word of its own. Words after the command become its positional parameters.
      index += text.replaceAll(/[^o]/gi, '').length
    } else if (/^[-+]./.test(text) && text !== '--') {
      if (!POSIX_SWITCHES.has(text)) return { kind: 'unread' }
    } else if (!/^--?$/.test(text)) {
      break
    }
  }
  const word = args[index]
  if (command) return word === undefined ? { kind: 'unread' } : { kind: 'command', word }
  return word === undefined || input ? { kind: 'input' } : { kind: 'script', word }
}

/**
 * Command of `sh -c <command>`, with runtime values rendered as placeholders.
 * @returns the word; `null` when an option prevents reading it; `undefined` for a script file or the shell's own input.
 */
function posixCommand(args: readonly ShellToken[]): ShellToken | null | undefined {
  for (let index = 0; index < args.length; index++) {
    const { text } = args[index] as ShellToken
    if (/^[-+]o$/i.test(text)) index++
    // Words after the command become its positional parameters, which the classifier sees as variables.
    else if (/^-[a-z]*c[a-z]*$/i.test(text)) return args[index + 1] ?? null
    else if (/^--./.test(text) && !POSIX_SWITCHES.has(text)) return null
    else if (!text.startsWith('-')) return undefined
  }
  return undefined
}

function classifyPosixShell(program: string, args: readonly ShellToken[], shells: ShellClassifiers): Verdict | undefined {
  const command = posixCommand(args)
  if (command === null) return unread(program, args)
  if (shells.grammarOnly === true) return command === undefined ? undefined : shells.posix(command.text)
  const verdicts: Verdict[] = []
  if (command !== undefined) {
    verdicts.push(shells.posix(command.text))
    if (PLAIN_SHELLS.has(program) && /\[\[|(?<!\$)\(\(/.test(command.text)) {
      verdicts.push(shells.posix(command.text.replaceAll('[[', '[').replaceAll(/(?<!\$)\(\(/g, '( (')))
    }
  }
  const source = shellSource(args)
  const written = source.kind === 'command' ? source.word : command
  if (written?.hasExpansion === true) verdicts.push(hidden(`${program} runs code that is only complete at runtime`, written.text))
  return verdicts.length === 0 ? undefined : strictest(verdicts)
}

/** PowerShell arguments from the first one that decides what runs. */
function afterPowershellSwitches(args: readonly ShellToken[]): readonly ShellToken[] {
  let index = 0
  for (; index < args.length; index++) {
    const flag = (args[index] as ShellToken).text.toLowerCase()
    if (POWERSHELL_POLICY.has(flag)) index++
    else if (!POWERSHELL_SWITCHES.has(flag)) break
  }
  return args.slice(index)
}

function powershellCommand([flag, ...rest]: readonly ShellToken[]): string | undefined {
  if (flag === undefined || !/^-c(?:ommand)?$/i.test(flag.text)) return undefined
  const text = literalText(rest)
  // `-` reads the command from input, and a double quote may be consumed on the way to the new process.
  return text === undefined || text === '-' || text.includes('"') ? undefined : text
}

/** Whether PowerShell is given a script file, or only asked for its version or help. `-File -` reads commands from input. */
function namesScriptFile(args: readonly ShellToken[]): boolean {
  const [first, second] = args.map(token => token.text)
  if (first === undefined) return false
  if (/^-f(?:ile)?$/i.test(first)) return second !== undefined && second !== '-'
  if (args.length === 1 && POWERSHELL_INFORMATION.test(first)) return true
  // Windows PowerShell joins these words into command text, so words with an operator or a quote are refused.
  return /\.ps1$/i.test(first) && args.every(token => !token.hasExpansion && /^[\w.\\/:=,+-]+$/.test(token.text))
}

/** Words of a `cmd /c` command that holds no operator, variable or escape. */
function cmdWords(args: readonly ShellToken[]): string[] | undefined {
  const flag = args.findIndex(token => token.text.toLowerCase() === '/c')
  if (flag === -1 || args.slice(0, flag).some(token => !/^\/[dsq]$/i.test(token.text))) return undefined
  const text = literalText(args.slice(flag + 1))
  return text === undefined || /[&|<>^%!()"\r\n]/.test(text) ? undefined : text.trim().split(/\s+/)
}

/**
 * Classify a call that starts a shell or a script host by the command it is given.
 * @param name - program name as written.
 * @param args - program arguments.
 * @param shells - classifiers of the languages the nested command can use.
 * @returns the nested command's classification; a verdict that asks when the command cannot be read; `undefined`
 *   when `name` starts no interpreter or a POSIX shell runs a script file or its own input.
 */
export function classifyNested(
  name: string, args: readonly ShellToken[], shells: ShellClassifiers,
): Verdict | undefined {
  const verdict = classifyInterpreterCall(programName(name), args, shells)
  return verdict === undefined ? undefined : wrapped(verdict)
}

function classifyInterpreterCall(program: string, args: readonly ShellToken[], shells: ShellClassifiers): Verdict | undefined {
  if (POSIX_SHELLS.has(program)) return classifyPosixShell(program, args, shells)
  if (isPowerShell(program)) {
    const operands = afterPowershellSwitches(args)
    const command = powershellCommand(operands)
    if (command !== undefined) return shells.powershell(command)
    return unread(program, args, namesScriptFile(operands) ? needsApproval : hidden)
  }
  if (program === 'cmd') {
    const words = cmdWords(args)
    if (words === undefined) return unread(program, args)
    const [command, ...rest] = words as [string, ...string[]]
    return CMD_BUILT_INS.has(command.toLowerCase()) ? HARMLESS : shells.windowsProgram(command, rest)
  }
  return UNREAD_INTERPRETERS.has(program) ? unread(program, args) : undefined
}
