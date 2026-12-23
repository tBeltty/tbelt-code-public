/** External programs that run without approval from a Windows shell, and the arguments that still need it. */

/** `git` subcommands that change nothing outside the repository's own bookkeeping or keep earlier work reachable. */
const GIT_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'status', 'log', 'diff', 'show', 'add', 'commit', 'fetch', 'pull', 'push', 'merge', 'rev-parse', 'ls-files', 'ls-tree',
  'blame', 'describe', 'shortlog', 'cat-file', 'branch', 'switch', 'init', '--version',
])

/** `git` arguments that discard work, rewrite a remote, write a chosen file or run another program. */
const GIT_REFUSED_OPTIONS = [
  'force', 'delete', 'mirror', 'prune', 'discard', 'move', 'output', 'exec', 'upload-pack', 'receive-pack', 'ext-diff', 'textconv',
  'template', 'separate-git-dir', 'strategy',
].join('|')
const GIT_REFUSED = new RegExp(`^(?:--(?:${GIT_REFUSED_OPTIONS})|[+:]|-(?!-)[a-z]*[dfCDMX])`)

/** Subcommands of package managers that run a program by name or change how scripts run. */
const PACKAGE_MANAGER_REFUSED = /^(?:exec|x|dlx|explore|config|c|set|node|uninstall|--(?:script-shell|global|prefix)(?:=.*)?|-g)$/

/** Interpreter options that take code or a module to load from the command line. */
const NODE_REFUSED = /^(?:-(?!-)[a-z]*[epric]|--(?:eval|print|require|import|loader|experimental-loader|interactive|env-file))/i
const PYTHON_REFUSED = /^-(?!-)[a-z]*[ci]/i

/** Programs that read code from their input when a pipeline feeds them. */
const INTERPRETERS: ReadonlySet<string> = new Set(['node', 'python', 'python3', 'py'])

/** Whether one program's arguments keep the call on the list. */
type ArgumentCheck = (args: readonly string[]) => boolean

const anyArguments: ArgumentCheck = () => true
const without = (refused: RegExp): ArgumentCheck => args => !args.some(arg => refused.test(arg))
/** An interpreter call that names a script or module, so its code is not on the command line or in its input. */
const script = (refused: RegExp): ArgumentCheck => args =>
  args.length > 0 && !args.includes('-') && without(refused)(args)

const packageManager = without(PACKAGE_MANAGER_REFUSED)

/** The closed list. A program that is not a key needs approval. */
const PROGRAMS: ReadonlyMap<string, ArgumentCheck> = new Map([
  ['git', args => GIT_SUBCOMMANDS.has(args[0] ?? '') && without(GIT_REFUSED)(args.slice(1))],
  ['node', script(NODE_REFUSED)],
  ['python', script(PYTHON_REFUSED)],
  ['python3', script(PYTHON_REFUSED)],
  ['py', script(PYTHON_REFUSED)],
  ['npm', packageManager],
  ['pnpm', packageManager],
  ['yarn', packageManager],
  ['pip', packageManager],
  ['pip3', packageManager],
  ['pytest', anyArguments],
  ['tsc', anyArguments],
  ['vitest', anyArguments],
  ['jest', anyArguments],
  ['cargo', without(/^(?:uninstall|install|--config.*)$/)],
  ['rustc', anyArguments],
  ['go', without(/^(?:clean|-w|-exec.*|-toolexec.*)$/)],
  ['dotnet', without(/^(?:exec|tool|nuget)$/)],
  ['rg', without(/^--pre/)],
  ['findstr', anyArguments],
  ['tree', anyArguments],
  ['whoami', anyArguments],
  ['hostname', args => args.length === 0],
  ['where', anyArguments],
])

/**
 * Whether the closed list names a program, with or without arguments that need approval.
 * @param program - lowercase program name without path or `.exe`.
 * @returns `true` when the list has an entry for it.
 */
export function hasListEntry(program: string): boolean {
  return PROGRAMS.has(program)
}

/**
 * Whether an external program call is on the closed list.
 * @param program - lowercase program name without path or `.exe`.
 * @param args - literal arguments.
 * @param piped - whether an earlier pipeline command feeds it.
 * @returns `true` when the call may run without approval.
 */
export function isListedProgram(program: string, args: readonly string[], piped: boolean): boolean {
  const check = PROGRAMS.get(program)
  if (check === undefined || (piped && INTERPRETERS.has(program))) return false
  return check(args)
}
