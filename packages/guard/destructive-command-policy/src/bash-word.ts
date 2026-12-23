/** Assembly of one Bash word from its quoted, unquoted and runtime parts. */

import type { ShellToken } from './tokenize.ts'

/** Stands in {@link BashWord.shape} for text that the shell does not read as syntax. */
const OPAQUE = ' '

/** One Bash word while it is read. */
export class BashWord {
  /** Text of the word, with a placeholder for each value known only at runtime. */
  text = ''
  /** The unquoted characters, with a blank for each quoted or runtime part; a blank never occurs unquoted in a word. */
  shape = ''
  /** Part of the word is only known at runtime. */
  private runtime = false
  /** Part of the word is only known at runtime and does not come from backquotes. */
  private computed = false

  /**
   * Add text that is known before the command runs.
   * @param text - the text after quote removal.
   * @param quoted - whether quotes or a backslash keep the shell from reading it as syntax.
   */
  literal(text: string, quoted: boolean): void {
    this.text += text
    this.shape += quoted ? OPAQUE : text
  }

  /**
   * Add a value that is only known when the command runs.
   * @param placeholder - text that stands for the value.
   * @param backquoted - whether the value is the output of commands between backquotes.
   */
  expansion(placeholder: string, backquoted = false): void {
    this.text += placeholder
    this.shape += OPAQUE
    this.runtime = true
    this.computed ||= !backquoted
  }

  /**
   * Finish the word.
   * @returns the token for the word.
   */
  token(): ShellToken {
    return { text: this.text, hasExpansion: this.runtime, ...this.runtime && !this.computed ? { backquoted: true as const } : {} }
  }
}
