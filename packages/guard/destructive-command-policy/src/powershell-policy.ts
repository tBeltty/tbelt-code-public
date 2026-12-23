/**
 * Approval policy for PowerShell. The commands that run without approval are a closed list: a command that is
 * not on it, a redirection to a file, and any syntax the reader does not support all need approval.
 */

import { classifyNested, isPowerShell, programName } from './nested.ts'
import { readPowerShell } from './powershell.ts'
import type { PowerShellCommand, PowerShellToken, ShellClassifiers, Verdict } from './types.ts'
import { hidden, HARMLESS, needsApproval, strictest, wrapped } from './verdict.ts'
import { hasListEntry, isListedProgram } from './windows-programs.ts'
import { runsAnotherCommand } from './wrappers.ts'

/** Built-in aliases of the listed commands, and of the commands named in {@link CHANGES_DATA}. */
const ALIASES: ReadonlyMap<string, string> = new Map(Object.entries({
  'ls': 'get-childitem', 'dir': 'get-childitem', 'gci': 'get-childitem',
  'cat': 'get-content', 'gc': 'get-content', 'type': 'get-content',
  'pwd': 'get-location', 'gl': 'get-location',
  'cd': 'set-location', 'sl': 'set-location', 'chdir': 'set-location',
  'pushd': 'push-location', 'popd': 'pop-location',
  'echo': 'write-output', 'write': 'write-output',
  'where': 'where-object', '?': 'where-object',
  'foreach': 'foreach-object', '%': 'foreach-object',
  'select': 'select-object', 'sort': 'sort-object', 'group': 'group-object', 'measure': 'measure-object',
  'compare': 'compare-object', 'diff': 'compare-object',
  'sls': 'select-string', 'gi': 'get-item', 'gp': 'get-itemproperty', 'gpv': 'get-itempropertyvalue',
  'gm': 'get-member', 'gcm': 'get-command', 'gal': 'get-alias', 'gv': 'get-variable', 'gmo': 'get-module',
  'gps': 'get-process', 'ps': 'get-process', 'gsv': 'get-service', 'gdr': 'get-psdrive', 'rvpa': 'resolve-path',
  'ft': 'format-table', 'fl': 'format-list', 'fw': 'format-wide', 'oh': 'out-host',
  'sleep': 'start-sleep', 'cls': 'clear-host', 'clear': 'clear-host', 'md': 'mkdir', 'ni': 'new-item',
  'ri': 'remove-item', 'rm': 'remove-item', 'rmdir': 'remove-item', 'rd': 'remove-item', 'del': 'remove-item',
  'erase': 'remove-item', 'clc': 'clear-content', 'sc': 'set-content', 'ac': 'add-content',
  'mi': 'move-item', 'mv': 'move-item', 'move': 'move-item', 'cp': 'copy-item', 'copy': 'copy-item', 'cpi': 'copy-item',
  'iex': 'invoke-expression', 'icm': 'invoke-command', 'saps': 'start-process', 'start': 'start-process',
  'spps': 'stop-process', 'kill': 'stop-process',
}))

/** Commands that only read, compute, print, wait, or move the shell between directories. */
const READ_ONLY: ReadonlySet<string> = new Set([
  'get-childitem', 'get-content', 'get-location', 'get-item', 'get-itemproperty', 'get-itempropertyvalue', 'get-member',
  'get-command', 'get-alias', 'get-variable', 'get-module', 'get-process', 'get-service', 'get-psdrive', 'get-date',
  'get-host', 'get-help', 'get-filehash', 'get-acl', 'get-unique', 'get-random', 'get-culture', 'get-uiculture',
  'get-timezone', 'get-executionpolicy', 'get-history', 'get-computerinfo', 'get-ciminstance',
  'set-location', 'push-location', 'pop-location', 'test-path', 'resolve-path', 'convert-path', 'join-path', 'split-path',
  'where-object', 'select-object', 'sort-object', 'group-object', 'measure-object', 'compare-object', 'select-string',
  'format-table', 'format-list', 'format-wide', 'format-hex', 'out-string', 'out-null', 'out-host', 'out-default',
  'write-output', 'write-host', 'write-error', 'write-warning', 'write-verbose', 'write-debug', 'write-information',
  'convertto-json', 'convertfrom-json', 'convertto-csv', 'convertfrom-csv', 'convertfrom-stringdata',
  'start-sleep', 'clear-host', 'exit',
])

/** Effect of commands that a prompt should describe by name rather than as unknown. */
const CHANGES_DATA: ReadonlyMap<string, string> = new Map([
  ['remove-item', 'deletes files or folders'],
  ['clear-content', 'empties files'],
  ['set-content', 'overwrites files'],
  ['add-content', 'writes to files'],
  ['out-file', 'overwrites files'],
  ['move-item', 'moves or replaces files'],
  ['copy-item', 'can overwrite files'],
  ['invoke-expression', 'runs text as a command'],
  ['invoke-command', 'runs a script block'],
  ['start-process', 'starts a program'],
  ['stop-process', 'stops running programs'],
])

/** Members of {@link CHANGES_DATA} whose arguments name another command, so approving one call says nothing about the next. */
const RUNS_ITS_ARGUMENTS: ReadonlySet<string> = new Set(['invoke-command', 'start-process'])

/** Cmdlets that run without approval with some arguments only. */
const PARTLY_LISTED: ReadonlySet<string> = new Set(['foreach-object', 'mkdir', 'new-item'])

/** `ForEach-Object` parameters whose value runs nothing. */
const LOOP_LIMITS: ReadonlySet<string> = new Set(['-throttlelimit', '-timeoutseconds'])

const NEW_ITEM_PARAMETERS: ReadonlySet<string> = new Set(['-itemtype', '-type', '-path', '-name'])

/** Canonical lowercase name of a command or external program. A path is kept, because the file it names may be any program. */
function canonicalName(name: string): string {
  return ALIASES.get(name.toLowerCase()) ?? (isPath(name) ? name : programName(name))
}

function isPath(name: string): boolean {
  return /[\\/]/.test(name)
}

/** `ForEach-Object` with a member name calls that member, so only script blocks are accepted. */
function takesOnlyBlocks(args: readonly PowerShellToken[]): boolean {
  return args.length > 0 && args.every(token => token.block || /^-(?:begin|process|end)$/i.test(token.text))
}

/** `ForEach-Object` with a member name, or with a script block that only exists when the command runs. */
function hidesLoopBody(args: readonly PowerShellToken[]): boolean {
  return !args.some(token => token.block) || args.some((token, index) => {
    if (token.block || LOOP_LIMITS.has(args[index - 1]?.text.toLowerCase() ?? '')) return false
    return token.hasExpansion || !/^-(?!m)/i.test(token.text)
  })
}

/** `Start-Process` with a program known only at runtime, or with PowerShell and no script file for it. */
function startsUnseenCommand(args: readonly PowerShellToken[]): boolean {
  const named = args.findIndex(token => /^-filepath$/i.test(token.text))
  const program = named === -1 ? args.find(token => !token.text.startsWith('-')) : args[named + 1]
  if (program?.hasExpansion === true) return true
  const text = args.map(token => token.text).join(' ')
  return args.some(token => isPowerShell(token.text)) && (!/\s-f(?:ile)?\s/i.test(text) || /\s-c/i.test(text))
}

/** Whether a command runs PowerShell text or a program that its own text does not show. */
function hidesItsCommand(canonical: string, args: readonly PowerShellToken[]): boolean {
  switch (canonical) {
    // `Invoke-Expression` hides its command the way an encoded one does.
    case 'invoke-expression': return true
    case 'invoke-command': return !args.some(token => token.block || /^-filepath$/i.test(token.text))
    case 'start-process': return startsUnseenCommand(args)
    case 'foreach-object': return hidesLoopBody(args)
    default: return false
  }
}

/** A plain file or directory that must not exist yet; links and other providers are refused. */
function createsPlainItem(args: readonly PowerShellToken[]): boolean {
  return args.every((token, index) => {
    if (token.block || token.hasExpansion || /^[a-z]\w+:/i.test(token.text)) return false
    const text = token.text.toLowerCase()
    const previous = args[index - 1]?.text.toLowerCase()
    if (previous === '-itemtype' || previous === '-type') return text === 'directory' || text === 'file'
    return !text.startsWith('-') || NEW_ITEM_PARAMETERS.has(text)
  })
}

/**
 * A deletion whose items the command does not name: piped in, or known only at runtime. Recursive and wildcard
 * deletions are recognized by their text.
 */
function deletesUnseenItems(canonical: string, { args, piped }: PowerShellCommand): boolean {
  return canonical === 'remove-item' && (piped || args.some(token => token.block || token.hasExpansion))
}

/**
 * Classify a redirection to a file.
 * @param command - the text that has it.
 * @returns a verdict that asks.
 */
export function classifyFileWrite(command: string): Verdict {
  return needsApproval('a redirection writes to a file', command)
}

/**
 * Classify one command of a PowerShell text.
 * @param command - a command that `readPowerShell` found.
 * @param shells - classifiers for the interpreters a command can start.
 * @returns `destructive: false` only when the command is on the closed list.
 */
export function classifyPowerShellCommand(command: PowerShellCommand, shells: ShellClassifiers): Verdict {
  const { name, args, piped } = command
  const canonical = canonicalName(name)
  if (READ_ONLY.has(canonical)) return HARMLESS
  if (canonical === 'foreach-object' && takesOnlyBlocks(args)) return HARMLESS
  if ((canonical === 'mkdir' || canonical === 'new-item') && createsPlainItem(args)) return HARMLESS
  const text = [canonical, ...args.map(token => token.text)].join(' ')
  const effect = CHANGES_DATA.get(canonical)
  if (effect !== undefined) {
    const reason = `${name} ${effect}`
    if (hidesItsCommand(canonical, args) || deletesUnseenItems(canonical, command)) return hidden(reason, text)
    return needsApproval(reason, text, !RUNS_ITS_ARGUMENTS.has(canonical))
  }
  if (hidesItsCommand(canonical, args)) return hidden(`${name} runs something that its text does not show`, text)
  const nested = classifyNested(name, args, shells)
  if (!isPath(name) && !args.some(token => token.block || token.hasExpansion)) {
    if (nested !== undefined) return nested
    if (isListedProgram(canonical, args.map(token => token.text), piped)) return HARMLESS
  }
  const unlisted = PARTLY_LISTED.has(canonical) || hasListEntry(canonical)
    ? needsApproval(`these arguments of ${name} are not on the list of commands that run without approval`, text)
    : needsApproval(`${name} is not on the list of commands that run without approval`, text, true)
  if (nested !== undefined) return strictest([nested, unlisted])
  return runsAnotherCommand([{ text: name, hasExpansion: false }, ...args]) ? wrapped(unlisted) : unlisted
}

/**
 * Classify text that PowerShell would run.
 * @param command - the raw command text.
 * @param shells - classifiers for the interpreters a command can start.
 * @returns `destructive: false` only when every command in the text is on the closed list; `unrecognized` when the
 *   text can be read and none of its commands off the list is a known destructive one.
 */
export function classifyPowerShell(command: string, shells: ShellClassifiers): Verdict {
  const line = readPowerShell(command)
  if (line === undefined) return hidden('this PowerShell command uses syntax that cannot be checked before it runs', command)
  const verdicts = line.commands.map(entry => classifyPowerShellCommand(entry, shells))
  const writesFile = line.writingExpressions.length > 0 || line.commands.some(entry => entry.writesFile)
  return strictest(writesFile ? [classifyFileWrite(command), ...verdicts] : verdicts)
}

/**
 * Classify one external program call against the closed list.
 * @param name - program name as written; a path is not on the list.
 * @param args - literal arguments.
 * @returns `destructive: false` only when the call is on the list.
 */
export function classifyWindowsProgram(name: string, args: readonly string[]): Verdict {
  if (!isPath(name) && isListedProgram(programName(name), args, false)) return HARMLESS
  const reason = `${name} is not on the list of programs that run without approval`
  return needsApproval(reason, [name, ...args].join(' '), !hasListEntry(programName(name)))
}

/**
 * Split a PowerShell text into one text per command, including commands inside script blocks and parentheses.
 * @param command - the raw command text.
 * @returns for each command, its text as written and its text with aliases resolved; `undefined` for unsupported syntax.
 */
export function powerShellSegments(command: string): { readonly written: string; readonly resolved: string }[] | undefined {
  const line = readPowerShell(command)
  if (line === undefined || line.commands.length === 0) return undefined
  return line.commands.map(entry => rebuiltCommand(entry))
}

/**
 * Rebuild one PowerShell command from its words.
 * @param command - a command that `readPowerShell` found.
 * @returns its text as written and its text with the alias resolved.
 */
export function rebuiltCommand(command: PowerShellCommand): { readonly written: string; readonly resolved: string } {
  const { name, args } = command
  const rest = args.map(token => ` ${token.text}`).join('')
  return { written: `${name}${rest}`, resolved: `${canonicalName(name)}${rest}` }
}
