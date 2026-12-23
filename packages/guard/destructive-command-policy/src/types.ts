/** Types shared by the command classifiers. */

import type { ShellToken } from './tokenize.ts'

/** Result of classifying a single command string. */
export interface DestructiveClassification {
  /** `true` when the command should require explicit confirmation before running. */
  destructive: boolean
  /** Human-readable explanation of which pattern matched, present only when `destructive` is `true`. */
  reason?: string
  /**
   * The command needs confirmation only because it is not known to be harmless: its text names what runs, and no
   * destructive command was recognized in it. PowerShell text that cannot be read never has this mark. A caller that
   * cannot ask uses it to tell both cases apart.
   */
  unrecognized?: true
}

/** The shell languages a nested interpreter call can be classified in. */
export interface ShellClassifiers {
  /** Classify text that a POSIX shell runs. */
  readonly posix: (command: string) => DestructiveClassification
  /** Classify text that PowerShell runs. */
  readonly powershell: (command: string) => DestructiveClassification
  /** Classify one external program call with literal arguments against the closed Windows list. */
  readonly windowsProgram: (name: string, args: readonly string[]) => DestructiveClassification
}

/** One argument of a PowerShell command. */
export interface PowerShellToken extends ShellToken {
  /** The argument is a script block; the commands inside it are listed with the line's other commands. */
  readonly block: boolean
}

/** One command invocation of a PowerShell line. */
export interface PowerShellCommand {
  /** Command name as written, without quotes. */
  readonly name: string
  /** Arguments in order; array commas and redirections are left out. */
  readonly args: readonly PowerShellToken[]
  /** The command reads the output of an earlier one in its pipeline. */
  readonly piped: boolean
}
