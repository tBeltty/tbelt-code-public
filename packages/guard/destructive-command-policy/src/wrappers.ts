/** Programs that run the command given as their arguments, and how to find that command. */

import { programName } from './nested.ts'
import type { ShellToken } from './tokenize.ts'

/** Options of one wrapper that can stand before the wrapped command. */
interface WrapperOptions {
  /** Single letters that take no value. */
  readonly flags?: string
  /** Single letters whose value is joined or in the next word. */
  readonly values?: string
  /** Long options without a value, or with an optional one after `=`. */
  readonly longFlags?: readonly string[]
  /** Long options whose value follows `=` or is the next word. */
  readonly longValues?: readonly string[]
  /** Words that stand between the options and the command. */
  readonly operands?: number
  /** `NAME=value` words can precede the command. */
  readonly assignments?: boolean
  /** The program appends words from its input to the command. */
  readonly appendsInput?: boolean
}

const TIMEOUT: WrapperOptions = {
  flags: 'v', values: 'ks', longFlags: ['foreground', 'preserve-status', 'verbose'], longValues: ['kill-after', 'signal'], operands: 1,
}

const WRAPPERS: ReadonlyMap<string, WrapperOptions> = new Map<string, WrapperOptions>([
  ['sudo', {
    flags: 'ABbEHiKklnPSsVv', values: 'CDghpRrTtUu', assignments: true,
    longFlags: [
      'askpass', 'background', 'login', 'non-interactive', 'preserve-env', 'reset-timestamp', 'set-home', 'shell', 'stdin', 'validate',
      'version',
    ],
    longValues: ['chdir', 'chroot', 'close-from', 'group', 'host', 'prompt', 'user'],
  }],
  ['doas', { flags: 'Lns', values: 'Cu' }],
  ['env', {
    flags: '0iv', values: 'CPu', assignments: true,
    longFlags: ['ignore-environment', 'null', 'debug', 'version'], longValues: ['chdir', 'unset'],
  }],
  ['nohup', {}],
  ['time', {
    flags: 'ahlpqv', values: 'fo', longFlags: ['append', 'portability', 'quiet', 'verbose'], longValues: ['format', 'output'],
  }],
  ['nice', { flags: '0123456789', values: 'n', longValues: ['adjustment'] }],
  ['ionice', { flags: 't', values: 'cnp', longFlags: ['ignore'], longValues: ['class', 'classdata'] }],
  ['timeout', TIMEOUT],
  ['gtimeout', TIMEOUT],
  ['stdbuf', { values: 'eio', longValues: ['error', 'input', 'output'] }],
  ['setsid', { flags: 'cfw', longFlags: ['ctty', 'fork', 'wait'] }],
  ['caffeinate', { flags: 'dimsu', values: 'tw' }],
  ['command', { flags: 'p' }],
  ['builtin', {}],
  ['exec', { flags: 'cl', values: 'a' }],
  ['busybox', {}],
  ['toybox', {}],
  ['xargs', {
    flags: '0oprtx', values: 'adEIJLnPRSs', appendsInput: true,
    longFlags: ['exit', 'interactive', 'no-run-if-empty', 'null', 'open-tty', 'verbose'],
    longValues: ['arg-file', 'delimiter', 'max-args', 'max-chars', 'max-lines', 'max-procs', 'replace'],
  }],
])

/** Unix shells by program name. */
export const SHELLS: ReadonlySet<string> = new Set(['sh', 'bash', 'dash', 'zsh', 'ksh', 'ash', 'mksh', 'rbash', 'fish', 'csh', 'tcsh'])
/** Other programs whose arguments name a command, a script or code for another shell or machine. */
const RUNNERS: ReadonlySet<string> = new Set([
  'eval', 'source', '.', 'trap', 'alias', 'set-alias', 'new-alias', 'sal', 'nal',
  'ssh', 'plink', 'mosh', 'psexec', 'winrs', 'su', 'runuser', 'pkexec', 'runas', 'gsudo', 'chroot', 'nsenter', 'unshare', 'systemd-run',
  'npx', 'bunx', 'pnpx', 'uvx', 'watch', 'parallel', 'flock', 'script', 'expect', 'strace', 'entr', 'at', 'batch', 'forfiles',
])
/** Programs that run a command inside a container or another machine with one of {@link RUNNING_SUBCOMMANDS}. */
const HOSTS: ReadonlySet<string> = new Set([
  'docker', 'docker-compose', 'podman', 'nerdctl', 'kubectl', 'oc', 'lxc', 'incus', 'vagrant', 'multipass', 'limactl', 'flatpak', 'adb',
])
const RUNNING_SUBCOMMANDS: ReadonlySet<string> = new Set(['exec', 'run', 'create', 'debug', 'ssh', 'shell'])

/** Stands for words that only exist when the command runs. */
const RUNTIME_WORD: ShellToken = { text: '$(...)', hasExpansion: true }

/** Words an option takes up: 1 or 2, or 0 when it is not one of the wrapper's. */
function optionWidth(text: string, options: WrapperOptions): 0 | 1 | 2 {
  if (text.startsWith('--')) {
    const [name, value] = text.slice(2).split('=', 2) as [string, string?]
    if (options.longFlags?.includes(name) === true) return 1
    if (options.longValues?.includes(name) === true) return value === undefined ? 2 : 1
    return 0
  }
  for (let index = 1; index < text.length; index++) {
    if (options.values?.includes(text.charAt(index)) === true) return index === text.length - 1 ? 2 : 1
    if (options.flags?.includes(text.charAt(index)) !== true) return 0
  }
  return 1
}

/** Commands that `find` runs, one per `-exec` action. */
function findCommands(args: readonly ShellToken[]): ShellToken[][] {
  const commands: ShellToken[][] = []
  for (let index = 0; index < args.length; index++) {
    if (!/^-(?:exec|ok)(?:dir)?$/.test((args[index] as ShellToken).text)) continue
    const command: ShellToken[] = []
    for (index++; index < args.length; index++) {
      const token = args[index] as ShellToken
      if (token.text === ';' || token.text === '+') break
      command.push(token.text === '{}' ? RUNTIME_WORD : token)
    }
    commands.push(command)
  }
  return commands
}

/**
 * Find the commands that a wrapper such as `sudo`, `env`, `xargs` or `find -exec` runs.
 * @param tokens - the invocation, program name first.
 * @returns the wrapped commands, empty when the program is no wrapper or only prints; `undefined` when an option is
 *   not known, so the wrapped command cannot be told apart from it.
 */
export function wrappedCommands(tokens: readonly ShellToken[]): readonly (readonly ShellToken[])[] | undefined {
  const program = programName((tokens[0] as ShellToken).text)
  const args = tokens.slice(1)
  if (program === 'find' || program === 'gfind') return findCommands(args)
  const options = WRAPPERS.get(program)
  if (options === undefined) return []
  // `command -v name` prints where a command is; it runs nothing.
  if (program === 'command' && /^-p?[vV]$/.test(args[0]?.text ?? '')) return []
  let index = 0
  while (index < args.length) {
    const { text } = args[index] as ShellToken
    if (text === '--') {
      index++
      break
    }
    if (text.startsWith('-') && text !== '-') {
      const width = optionWidth(text, options)
      if (width === 0) return undefined
      index += width
    } else if (options.assignments === true && /^[A-Za-z_]\w*=/.test(text)) {
      index++
    } else {
      break
    }
  }
  const command = args.slice(index + (options.operands ?? 0))
  if (command.length === 0) return []
  return [options.appendsInput === true ? [...command, RUNTIME_WORD] : command]
}

/**
 * Whether a program runs another command that its arguments name, so that approving one call says nothing about the
 * next one.
 * @param tokens - the invocation, program name first.
 * @returns `true` for wrappers, shells, remote shells and calls that start a command in a container.
 */
export function runsAnotherCommand(tokens: readonly ShellToken[]): boolean {
  const [program, ...args] = tokens.map(token => programName(token.text)) as [string, ...string[]]
  if (RUNNERS.has(program) || [program, ...args].some(name => WRAPPERS.has(name) || SHELLS.has(name))) return true
  if (HOSTS.has(program) && args.some(name => RUNNING_SUBCOMMANDS.has(name))) return true
  return wrappedCommands(tokens)?.length !== 0
}
