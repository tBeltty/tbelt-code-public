/**
 * Reader for the subset of PowerShell that can be classified without running it: commands with literal,
 * variable, script-block and parenthesized arguments, pipelines, chains, comparisons, simple assignments and
 * literal console writes. Every other construct is refused, so a caller treats the line as unknown.
 */

import type { PowerShellCommand, PowerShellToken } from './types.ts'
import { UnsupportedSyntax } from './unsupported-syntax.ts'

/** What the reader found in a line it understood. */
export interface PowerShellLine {
  /** Every command the line can run, including those inside script blocks and parentheses. */
  readonly commands: readonly PowerShellCommand[]
  /** Every expression, as written, whose output a redirection writes to a file. */
  readonly writingExpressions: readonly string[]
}

/** Curly quotes, which PowerShell accepts in place of straight ones, even to close a string. */
const CURLY_QUOTES = /[\u2018-\u201F]/
const SPACE = /[ \t]/
const WORD = /[\p{L}\p{N}_./\\:*?=+%^~![\]@#-]/u
const COMMAND_NAME = /[A-Za-z][\w.-]*(?=[\s;|&)}]|$)|[?%](?=[\s{(])/y
const ANCHORED_PATH = String.raw`(?:[a-z]:|\.{1,2}|~)?(?:[\\/][\w.+-]+)+`
const SCRIPT_PATH = String.raw`[\w.-]+(?:[\\/][\w.+-]+)*[\\/][\w.+-]*\.(?:ps1|exe|cmd|bat)`
/** A program or script file named by a path. A module-qualified cmdlet looks alike, so a bare first folder needs a file suffix. */
const COMMAND_PATH = new RegExp(String.raw`(?:${ANCHORED_PATH}|${SCRIPT_PATH})(?=[\s;|&)}]|$)`, 'iy')
const WORD_END = /[\s;|)},>&]|$/y
const VARIABLE = /\$(?:(?:[A-Za-z]+:)?[A-Za-z_]\w*|[_?^$](?!\w))/y
const PROPERTY_PATH = /(?:\.[A-Za-z_]\w*|\[-?\d+\])*/y
const NUMBER = /\d+(?:\.\d+)?(?:[kmgt]b)?(?![\w.]\w)/iy
const COMPARISON = 'eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|replace|split'
const OPERATOR = new RegExp(String.raw`-(?:[ci]?(?:${COMPARISON})|and|or|join|f)(?!\w)|\.\.|[-+*/,](?!=)`, 'iy')
const NOT = /(?:-not(?!\w)|!)/iy
const CONSOLE_WRITE = /\[(?:System\.)?Console\]::(?:Out\.|Error\.)?Write(?:Line)?\(/iy
const REDIRECTION = /[1-6*]?>{1,2}/y
const MERGE = /&[12]/y
const ASSIGNMENT = /[ \t]*(?:[-+*/]?=)(?!=)/y

/** Variables whose assignment changes how later commands of the same shell run. */
const RESERVED_VARIABLE = /^(?:ps|confirm|whatif|ofs$|execution|output|home$|maximum)/i

/** Recursive-descent reader over one command text. */
class Reader {
  readonly commands: PowerShellCommand[] = []
  readonly writingExpressions: string[] = []
  private at = 0

  constructor(private readonly source: string) {}

  /** Match a sticky pattern at the current position and move past it. */
  private take(pattern: RegExp): string | undefined {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.source)
    if (match === null) return undefined
    this.at += match[0].length
    return match[0]
  }

  /** Whether a sticky pattern matches here, without moving. */
  private matches(pattern: RegExp): boolean {
    pattern.lastIndex = this.at
    return pattern.test(this.source)
  }

  private peek(text: string): boolean {
    return this.source.startsWith(text, this.at)
  }

  private get char(): string {
    return this.source.charAt(this.at)
  }

  private get ended(): boolean {
    return this.at >= this.source.length
  }

  /** Move past blanks, escaped line ends and comments; `lines` also passes line ends. */
  private skip(lines: boolean): void {
    while (!this.ended) {
      if (SPACE.test(this.char) || (lines && /[\r\n]/.test(this.char))) this.at++
      else if (this.take(/`\r?\n/y) !== undefined) continue
      else if (this.char === '#') this.take(/[^\r\n]*/y)
      else return
    }
  }

  /** Read statements up to `closer`, or to the end of the text when it is empty. */
  statements(closer: '' | ')' | '}'): void {
    while (true) {
      this.skip(true)
      if (this.ended) {
        if (closer !== '') throw new UnsupportedSyntax('PowerShell')
        return
      }
      if (this.char === closer) {
        this.at++
        return
      }
      if (this.take(/;/y) !== undefined) continue
      this.pipeline()
      this.skip(false)
      while (this.take(/&&|\|\|/y) !== undefined) {
        this.skip(true)
        this.pipeline()
        this.skip(false)
      }
      if (this.char !== closer && !/^(?:[;\r\n]|$)/.test(this.char)) {
        throw new UnsupportedSyntax('PowerShell')
      }
    }
  }

  private pipeline(): void {
    const start = this.at
    const variable = this.take(VARIABLE)
    if (variable !== undefined && this.take(ASSIGNMENT) !== undefined) {
      const name = variable.slice(1)
      if (!/^[A-Za-z_]\w*$/.test(name) || RESERVED_VARIABLE.test(name)) throw new UnsupportedSyntax('PowerShell')
      this.skip(true)
      this.pipeline()
      return
    }
    this.at = start
    let piped = false
    do {
      this.skip(piped)
      this.element(piped)
      piped = true
      this.skip(false)
    } while (this.take(/\|(?!\|)/y) !== undefined)
  }

  /** Read one pipeline stage: an expression, a literal console write, or a command. */
  private element(piped: boolean): void {
    const start = this.at
    if (this.take(CONSOLE_WRITE) !== undefined) {
      this.skip(false)
      if (this.char !== ')') this.operand()
      this.skip(false)
      if (this.take(/\)/y) === undefined) throw new UnsupportedSyntax('PowerShell')
      this.redirections(start)
      return
    }
    if (/["'$(@!\d-]/.test(this.char)) {
      this.expression()
      this.redirections(start)
      return
    }
    const called = this.take(/&(?!&)/y) !== undefined
    if (called) this.skip(false)
    const name = called && /["']/.test(this.char) ? this.literal() : this.take(COMMAND_NAME) ?? this.take(COMMAND_PATH)
    // `foreach` opens a loop statement unless a pipeline feeds it.
    if (name === undefined || (!piped && !called && name.toLowerCase() === 'foreach')) throw new UnsupportedSyntax('PowerShell')
    const args: PowerShellToken[] = []
    const command = { source: '', name, args, piped, writesFile: false }
    this.commands.push(command)
    while (true) {
      this.skip(false)
      if (this.ended || /[;|)}\r\n]/.test(this.char) || this.peek('&&')) break
      const target = this.redirection()
      if (target === 'file') command.writesFile = true
      if (target === undefined && this.take(/,/y) === undefined) args.push(this.argument())
    }
    command.source = this.source.slice(start, this.at).trim()
  }

  /** A quoted command name; it must not contain a variable. */
  private literal(): string {
    const token = this.quotedWord()
    if (token.hasExpansion) throw new UnsupportedSyntax('PowerShell')
    return token.text
  }

  /** A word that opens with a quote. PowerShell ends it at the closing quote, so adjoining text is refused. */
  private quotedWord(): PowerShellToken {
    const token = this.string()
    if (!this.matches(WORD_END)) throw new UnsupportedSyntax('PowerShell')
    return token
  }

  private expression(): void {
    this.operand()
    while (true) {
      this.skip(false)
      if (this.take(OPERATOR) === undefined) return
      this.skip(true)
      this.operand()
    }
  }

  private operand(): void {
    while (this.take(NOT) !== undefined) this.skip(false)
    if (/["']/.test(this.char)) {
      this.string()
    } else if (this.take(NUMBER) === undefined && !this.group() && !this.variable()) {
      throw new UnsupportedSyntax('PowerShell')
    }
  }

  /** Read a variable with its properties; a method call after it is refused by the caller. */
  private variable(): boolean {
    if (this.take(VARIABLE) === undefined) return false
    this.properties()
    return true
  }

  private properties(): void {
    this.take(PROPERTY_PATH)
    if (/[([{:]/.test(this.char)) throw new UnsupportedSyntax('PowerShell')
  }

  /** Read `(…)`, `$(…)` or `@(…)` with its properties. */
  private group(): boolean {
    if (this.take(/[$@]?\(/y) === undefined) return false
    this.statements(')')
    this.properties()
    return true
  }

  /** Read one quoted string. A subexpression inside it is refused. */
  private string(): PowerShellToken {
    const quote = this.char
    this.at++
    let text = ''
    let hasExpansion = false
    while (true) {
      if (this.ended) throw new UnsupportedSyntax('PowerShell')
      if (this.char === quote) {
        this.at++
        if (this.char !== quote) return { text, hasExpansion, block: false }
      } else if (quote === '"' && this.char === '`') {
        this.at++
      } else if (quote === '"' && this.char === '$') {
        if (/[({]/.test(this.source.charAt(this.at + 1))) throw new UnsupportedSyntax('PowerShell')
        hasExpansion = true
      }
      text += this.char
      this.at++
    }
  }

  /** Read one argument: a script block, a group, or adjoining bare, quoted and variable parts. */
  private argument(): PowerShellToken {
    if (this.take(/\{/y) !== undefined) {
      this.statements('}')
      return { text: '{...}', hasExpansion: false, block: true }
    }
    if (this.group()) return { text: '$(...)', hasExpansion: true, block: false }
    // `@name` passes hidden parameters, and `--%` hands the rest to a program unread.
    if (this.char === '@' || this.peek('--%')) throw new UnsupportedSyntax('PowerShell')
    if (/["']/.test(this.char)) return this.quotedWord()
    let text = ''
    let hasExpansion = false
    while (true) {
      const start = this.at
      if (/["']/.test(this.char)) {
        const part = this.string()
        text += part.text
        hasExpansion ||= part.hasExpansion
      } else if (this.variable()) {
        text += this.source.slice(start, this.at)
        hasExpansion = true
      } else if (WORD.test(this.char)) {
        text += this.char
        this.at++
      } else if (text !== '' && this.matches(WORD_END)) {
        return { text, hasExpansion, block: false }
      } else {
        throw new UnsupportedSyntax('PowerShell')
      }
    }
  }

  /** Read the redirections of the expression that starts at `start`. */
  private redirections(start: number): void {
    let writesFile = false
    while (true) {
      this.skip(false)
      const target = this.redirection()
      if (target === undefined) break
      writesFile ||= target === 'file'
    }
    if (writesFile) this.writingExpressions.push(this.source.slice(start, this.at).trim())
  }

  /** Read one redirection and tell whether it writes to a file; `undefined` when there is none. */
  private redirection(): 'file' | 'elsewhere' | undefined {
    if (this.take(REDIRECTION) === undefined) return undefined
    if (this.take(MERGE) !== undefined) return 'elsewhere'
    this.skip(false)
    return this.argument().text.toLowerCase() === '$null' ? 'elsewhere' : 'file'
  }
}

/**
 * Read a PowerShell command text.
 * @param source - text that PowerShell would run.
 * @returns the commands it can run, or `undefined` when any part is outside the supported subset.
 */
export function readPowerShell(source: string): PowerShellLine | undefined {
  if (CURLY_QUOTES.test(source)) return undefined
  const reader = new Reader(source)
  try {
    reader.statements('')
  } catch (error: unknown) {
    /* v8 ignore next -- the reader raises no other error; a defect in it must not pass as a readable line */
    if (!(error instanceof UnsupportedSyntax)) throw error
    return undefined
  }
  return { commands: reader.commands, writingExpressions: reader.writingExpressions }
}
