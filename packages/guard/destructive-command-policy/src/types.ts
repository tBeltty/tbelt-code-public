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

/** A classification while the text around it is still being read. */
export interface Verdict extends DestructiveClassification {
  /** The command that needs confirmation is run by another one, such as `bash -c` or `eval`. */
  readonly wrapped?: true
}

/** One command invocation of a Bash text. */
export interface BashCommand {
  /** The invocation as written, with its assignments and redirections. */
  readonly source: string
  /** Command name and arguments; assignments before the name and redirections are left out. */
  readonly words: readonly ShellToken[]
  /** Commands whose output it can read as input: the earlier stages of its pipelines, or those in its own redirection. */
  readonly inInput: readonly BashCommand[]
}

/** The shell languages a nested interpreter call can be classified in. */
export interface ShellClassifiers {
  /** Classify text that a POSIX shell runs. */
  readonly posix: (command: string) => Verdict
  /** Classify text that PowerShell runs. */
  readonly powershell: (command: string) => Verdict
  /** Classify one external program call with literal arguments against the closed Windows list. */
  readonly windowsProgram: (name: string, args: readonly string[]) => Verdict
  /** POSIX text is read by the POSIX grammar alone, also the code of `bash -c`. */
  readonly grammarOnly?: true
}

/** One argument of a PowerShell command. */
export interface PowerShellToken extends ShellToken {
  /** The argument is a script block; the commands inside it are listed with the line's other commands. */
  readonly block: boolean
}

/** One command of a text with its classification. */
export interface ClassifiedCommand {
  /** The command as written. */
  readonly source: string
  /** Its words joined with single spaces; a substitution is a placeholder. */
  readonly written: string
  /** For PowerShell, `written` with the alias of the command name resolved. */
  readonly resolved?: string
  /** Its classification in the text, with the commands inside it; a reason that quotes a text quotes the whole one. */
  readonly classification: DestructiveClassification
  /** The command itself needs approval, whatever the commands inside it do. */
  readonly asks: boolean
}

/** One command invocation of a PowerShell line. */
export interface PowerShellCommand {
  /** The invocation as written, with its redirections. */
  readonly source: string
  /** Command name as written, without quotes. */
  readonly name: string
  /** Arguments in order; array commas and redirections are left out. */
  readonly args: readonly PowerShellToken[]
  /** The command reads the output of an earlier one in its pipeline. */
  readonly piped: boolean
  /** One of its redirections writes to a file. */
  readonly writesFile: boolean
}
