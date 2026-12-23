/**
 * Reader for Bash text. It lists every command the text can start: on every line, in every branch and loop, in
 * functions, substitutions and here-documents. It decides nothing about them. Text with a construct that it does not
 * read completely is refused as a whole, so a caller never sees a partial list.
 */

import { BashWord } from './bash-word.ts'
import type { ShellToken } from './tokenize.ts'
import type { BashCommand } from './types.ts'
import { UnsupportedSyntax } from './unsupported-syntax.ts'

/** Nesting that the reader follows; deeper text is refused. */
const MAX_DEPTH = 40

const BLANKS = /(?:[ \t]|\\\n)+/y
/** A word made only of keyword characters. A line continuation can split a keyword. */
const KEYWORD = /(?:[a-z!{}[\]]|\\\n)+(?=[ \t\n;&|()<>]|$)/y
const WORD_END = /[ \t\n;&|()<>]/
const COMMAND_END = /[\n;&|)]/
const VARIABLE = /\$(?:[A-Za-z_]\w*|[0-9@*#?$!-])/y
/** The start of `${…}` up to its operator or closing brace. */
const PARAMETER = /\$\{[#!]?(?:[A-Za-z_]\w*|[0-9]+|[@*#?$!-])(?=[}[:+=?#%/^,@~-])/y
/** `${name@P}` expands the value like a prompt, which runs the substitutions in it. */
const PROMPT_EXPANSION = /(?:^|\])@P/
const REDIRECTION = /(?:[0-9]+|\{[A-Za-z_]\w*\})?(?:<<<|<<-?|<>|<&|<(?!\()|>>|>&|>\||>(?!\())|&>>?/y
const DESCRIPTOR = /^(?:[0-9]+|\{\w+\})/
const DELIMITER = /(?:'[^'"\\\n]*'|"[^'"\\$`\n]*"|\\[^\n]|[^\s;&|()<>'"\\$`])+/y
/** What can follow the delimiter of a here-document; anything else is a part of it that `DELIMITER` does not cover. */
const DELIMITER_END = /(?=[ \t\n;&|)]|[<>](?!\()|$)/y
/** Line continuations before a character that could belong to the operator in front of them. */
const SPLIT_OPERATOR = /^(?:\\\n)+[-<>&|(]/
const ASSIGNMENT = /^([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/
const OPEN_SUBSCRIPT = /^(?:[A-Za-z_]\w*)?\[[^\]]*$/
/** The start of an extended pattern such as `!(a|b)`. An empty one is the head of a function such as `f+()`. */
const PATTERN_LIST = /[?*+@!]\((?!\))/y
/** A single-quoted part that reads the same whether the shell takes its quotes as quotes or as text. */
const PLAIN_QUOTED = /'(?:[^'"$`\\{}]|\$(?=\w))*'/y
/** Text of `$[…]` that no shell reads as an operator or a comment. */
const OLD_ARITHMETIC = /(?:[\w \t+*/%.,?:!~^=-]|(?<=\w)#)+/y
/** Words that Bash reads as a command name after a redirection, and as a keyword when it prints and reads the text again. */
const LATE_KEYWORD = /^(?:!|\{|\}|\[\[|if|then|else|elif|fi|for|while|until|do|done|case|esac|select|function|coproc)$/
/** A word that Bash reads as the descriptor of the redirection after it. */
const DETACHED_DESCRIPTOR = /^(?:[0-9]+|\{\w+\})$/
const FUNCTION_NAME = /^[\w.:+-]+$/
const ANSI_STRING = /'((?:[^'\\]|\\[^])*)'/y
const ANSI_ESCAPE = /\\(?:([0-7]{1,3})|(x[0-9a-fA-F]{1,2}|u[0-9a-fA-F]{1,4}|U[0-9a-fA-F]{1,8})|c(\\\\|[^])|[^])/g
const ANSI_CHARACTERS: ReadonlyMap<string, string> = new Map([
  ['a', '\x07'], ['b', '\b'], ['e', '\x1B'], ['E', '\x1B'], ['f', '\f'], ['n', '\n'], ['r', '\r'], ['t', '\t'], ['v', '\v'],
  ['\\', '\\'], ['\'', '\''], ['"', '"'], ['?', '?'],
])

/** Builtins whose arguments are read as assignments. */
const DECLARATIONS: ReadonlySet<string> = new Set(['declare', 'typeset', 'local', 'export', 'readonly'])
/** Keywords that end the list of commands before them. */
const CLOSING: ReadonlySet<string> = new Set(['then', 'elif', 'else', 'fi', 'do', 'done', 'esac', '}'])

/** A here-document whose body starts after the current line. */
interface HereDocument {
  readonly delimiter: string
  readonly quoted: boolean
  readonly stripsTabs: boolean
}

function refuse(): never {
  throw new UnsupportedSyntax('Bash')
}

/** Decode the escapes of a `$'…'` string. */
function decodeAnsi(text: string): string {
  const decoded = text.replace(ANSI_ESCAPE, (escape: string, octal?: string, hex?: string, control?: string) => {
    if (control !== undefined) return control === '?' ? '\x7F' : String.fromCharCode(control.toUpperCase().charCodeAt(0) & 0x1F)
    if (octal === undefined && hex === undefined) {
      if (escape === '\\c') refuse()
      return ANSI_CHARACTERS.get(escape.slice(1)) ?? escape
    }
    const code = hex === undefined ? Number.parseInt(escape.slice(1), 8) & 0xFF : Number.parseInt(hex.slice(1), 16)
    if (code > 0x10FFFF) refuse()
    return String.fromCodePoint(code)
  })
  // Bash ends the string at a zero character.
  return decoded.replace(/\0[^]*/, '')
}

/** Recursive-descent reader over one text. */
class Reader {
  private at = 0
  /** Here-documents of the current line, whose bodies start on the next one. */
  private pending: HereDocument[] = []
  /** Start and end of the line ends after `&&`, `||` and `|`. */
  private readonly continued: [number, number][] = []

  /**
   * @param source - the text to read.
   * @param found - receives every command, inner ones before the command that holds them.
   * @param depth - nesting level of the text.
   * @param upstream - commands whose output the text can read as its input.
   */
  constructor(
    private readonly source: string, private readonly found: BashCommand[], private depth: number, private upstream: readonly BashCommand[],
  ) {}

  /** Match a sticky pattern at the current position and move past it. */
  private take(pattern: RegExp): string | undefined {
    pattern.lastIndex = this.at
    const match = pattern.exec(this.source)
    if (match === null) return undefined
    this.at += match[0].length
    return match[0]
  }

  private demand(pattern: RegExp): string {
    return this.take(pattern) ?? refuse()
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

  /** The current character, refusing the end of the text. */
  private get inside(): string {
    if (this.ended) refuse()
    return this.char
  }

  /** Count one nesting level; the caller restores the depth when it leaves the level. */
  private enter(): void {
    if (++this.depth > MAX_DEPTH) refuse()
  }

  /** Refuse an operator that a line continuation splits. The caller has just read its first part. */
  private wholeOperator(): void {
    if (this.char === '\\' && SPLIT_OPERATOR.test(this.source.slice(this.at))) refuse()
  }

  /** Move past blanks, line continuations and a comment. */
  private blanks(): void {
    this.take(BLANKS)
    if (this.char === '#') this.take(/[^\n]*/y)
  }

  /** Move past blanks, comments and line ends, reading the here-documents that start after a line end. */
  private lines(): void {
    this.blanks()
    while (this.char === '\n') {
      this.at++
      for (const document of this.pending.splice(0)) this.hereDocument(document)
      this.blanks()
    }
  }

  /** Move past the line ends that can follow `&&`, `||` and `|`. */
  private continuation(): void {
    const start = this.at
    const documents = this.pending.length
    this.lines()
    if (documents === 0 && this.source.slice(start, this.at).includes('\n')) this.continued.push([start, this.at])
  }

  /**
   * The text with each line end after `&&`, `||` and `|` replaced by a blank. Call it after `program`.
   * @returns the text.
   */
  joined(): string {
    return this.continued.toReversed().reduce((text, [start, end]) => `${text.slice(0, start)} ${text.slice(end)}`, this.source)
  }

  /** Refuse a quoted or nested line end between a here-document operator and its body. */
  private sameLine(start: number): void {
    if (this.pending.length > 0 && this.source.slice(start, this.at).includes('\n')) refuse()
  }

  private keyword(): string {
    const start = this.at
    const word = this.take(KEYWORD) ?? ''
    this.at = start
    return word.replaceAll('\\\n', '')
  }

  private takeKeyword(word: string): boolean {
    if (this.keyword() !== word) return false
    this.take(KEYWORD)
    return true
  }

  private demandKeyword(word: string): void {
    if (!this.takeKeyword(word)) refuse()
  }

  /** Read the whole text as commands. */
  program(): void {
    this.list()
    if (!this.ended || this.pending.length > 0) refuse()
  }

  /** Read the whole text as the body of an unquoted here-document. */
  template(): void {
    const word = new BashWord()
    while (!this.ended) {
      if (this.char === '\\') this.at += 2
      else if (!this.expansion(word, true)) this.at++
    }
  }

  private nested(text: string): Reader {
    return new Reader(text, this.found, this.depth + 1, this.upstream)
  }

  /** Read commands up to the end of the text, a closing parenthesis, a closing keyword or the end of a `case` branch. */
  private list(): void {
    this.lines()
    while (!this.ended && !this.closes()) {
      this.conditional()
      if (this.take(/;(?![;&])|&(?!&)/y) === undefined && this.char !== '\n') return
      this.lines()
    }
  }

  private closes(): boolean {
    return this.char === ')' || this.peek(';;') || this.peek(';&') || CLOSING.has(this.keyword())
  }

  /** Read pipelines joined by `&&` and `||`. */
  private conditional(): void {
    this.pipeline()
    while (this.take(/&&|\|\|/y) !== undefined) {
      this.continuation()
      this.pipeline()
    }
  }

  private pipeline(): void {
    const outer = this.upstream
    const first = this.found.length
    this.stage()
    while (this.take(/\|&?(?!\|)/y) !== undefined) {
      this.continuation()
      this.upstream = [...outer, ...this.found.slice(first)]
      this.stage()
    }
    this.upstream = outer
  }

  private stage(): void {
    while (this.takeKeyword('!') || this.timed()) this.blanks()
    this.command()
    this.blanks()
  }

  /** Take the `time` keyword. With an option other than `-p`, or without a command, `time` is an ordinary program. */
  private timed(): boolean {
    const start = this.at
    if (this.takeKeyword('time')) {
      this.blanks()
      if (this.take(/-p(?=[ \t])/y) !== undefined) this.blanks()
      if (!this.ended && !/[-\n;&|)]/.test(this.char)) return true
      this.at = start
    }
    return false
  }

  private command(): void {
    this.enter()
    const keyword = this.keyword()
    switch (keyword) {
      case 'if': this.branches(); break
      case 'while':
      case 'until':
        this.take(KEYWORD)
        this.list()
        this.loopBody()
        break
      case 'for':
      case 'select':
        this.take(KEYWORD)
        this.loop()
        break
      case 'case': this.cases(); break
      case '{': this.group(); break
      case '[[': this.test(); break
      case 'function':
        this.take(KEYWORD)
        this.blanks()
        if (!FUNCTION_NAME.test(this.word().shape)) refuse()
        this.blanks()
        this.functionBody(this.char === '(')
        break
      // Bash runs a coprocess with descriptors that later commands use.
      case 'coproc': return refuse()
      default:
        if (this.peek('((')) {
          this.at += 2
          this.arithmetic()
        } else if (this.char === '(') {
          this.at++
          this.wholeOperator()
          this.list()
          this.demand(/\)/y)
        } else {
          this.simple()
        }
    }
    this.blanks()
    while (this.redirection() !== undefined) this.blanks()
    this.depth--
  }

  private branches(): void {
    do {
      this.take(KEYWORD)
      this.list()
      this.demandKeyword('then')
      this.list()
    } while (this.keyword() === 'elif')
    if (this.takeKeyword('else')) this.list()
    this.demandKeyword('fi')
  }

  private group(): void {
    this.demandKeyword('{')
    this.list()
    this.demandKeyword('}')
  }

  private loopBody(): void {
    this.demandKeyword('do')
    this.list()
    this.demandKeyword('done')
  }

  private loop(): void {
    this.blanks()
    if (this.peek('((')) {
      this.at += 2
      this.arithmetic()
      this.blanks()
    } else {
      this.demand(/[A-Za-z_]\w*(?=[ \t\n;])/y)
      this.lines()
      if (this.take(/in(?=[ \t\n;])/y) !== undefined) {
        this.blanks()
        while (!/[;\n]/.test(this.inside)) {
          this.word()
          this.blanks()
        }
      }
    }
    this.take(/;/y)
    this.lines()
    if (this.keyword() === '{') this.group()
    else this.loopBody()
  }

  private cases(): void {
    this.take(KEYWORD)
    this.blanks()
    this.word()
    this.lines()
    this.demand(/in(?=[ \t\n])/y)
    this.lines()
    while (!this.takeKeyword('esac')) {
      this.take(/\(/y)
      do {
        this.blanks()
        this.word()
        this.blanks()
      } while (this.take(/\|/y) !== undefined)
      this.demand(/\)/y)
      this.list()
      if (this.take(/;;&?|;&/y) === undefined && this.keyword() !== 'esac') refuse()
      this.lines()
    }
  }

  /** Read `[[ … ]]`, whose operators separate words but start no command. */
  private test(): void {
    this.take(KEYWORD)
    while (true) {
      const start = this.at
      while (this.take(BLANKS) !== undefined || this.take(/\n/y) !== undefined) continue
      this.sameLine(start)
      // Bash reads `#` here as a comment or as part of a pattern, depending on the operator before it.
      if (this.char === '#') refuse()
      if (this.take(/\]\](?=[ \t\n;&|()<>]|$)/y) !== undefined) return
      if (this.take(/&&|\|\||[()|]|[<>](?!\()/y) === undefined) this.word({ patterns: false })
    }
  }

  private functionBody(parentheses: boolean): void {
    if (parentheses) this.demand(/\([ \t]*\)/y)
    this.lines()
    this.command()
  }

  /** Read a command name with its arguments, assignments and redirections, or the head of `name() …`. */
  private simple(): void {
    const start = this.at
    const words: ShellToken[] = []
    let inInput = this.upstream
    let name: BashWord | undefined
    let end = start
    while (true) {
      this.blanks()
      const first = this.found.length
      const redirected = this.redirection()
      if (redirected !== undefined) {
        end = this.at
        if (redirected === 'input') inInput = this.found.slice(first)
        continue
      }
      if (this.ended || COMMAND_END.test(this.char)) break
      if (this.char === '(') {
        if (name === undefined || !FUNCTION_NAME.test(name.shape) || this.source.slice(start, this.at).trim() !== name.shape) refuse()
        this.functionBody(true)
        return
      }
      // Only a word that can still be an assignment, or a declared one, has a subscript that blanks do not end.
      const word = this.word({ argument: name !== undefined && !DECLARATIONS.has(name.text) })
      const assigned = ASSIGNMENT.test(word.shape)
      if (assigned && (name === undefined || DECLARATIONS.has(name.text))) this.array(word)
      end = this.at
      if (assigned && name === undefined) continue
      if (name === undefined && LATE_KEYWORD.test(word.shape)) refuse()
      name ??= word
      words.push(word.token())
    }
    if (this.at === start) refuse()
    if (words.length > 0) this.found.push({ source: this.source.slice(start, end), words, inInput })
  }

  /** Read the elements of an array that an assignment word opens. */
  private array(word: BashWord): void {
    if (this.char !== '(' || !word.shape.endsWith('=')) return
    this.at++
    this.lines()
    while (this.take(/\)/y) === undefined) {
      this.word()
      this.lines()
    }
  }

  /**
   * Read one redirection.
   * @returns `undefined` when there is none, and `input` when it gives a command its standard input.
   */
  private redirection(): 'input' | 'other' | undefined {
    const written = this.take(REDIRECTION)
    if (written === undefined) return undefined
    const descriptor = DESCRIPTOR.exec(written)?.[0] ?? ''
    const operator = written.slice(descriptor.length)
    this.wholeOperator()
    this.blanks()
    if (operator === '<<' || operator === '<<-') {
      const word = this.demand(DELIMITER)
      this.demand(DELIMITER_END)
      const delimiter = word.replaceAll(/'([^']*)'|"([^"]*)"|\\([^])/g, '$1$2$3')
      this.pending.push({ delimiter, quoted: /['"\\]/.test(word), stripsTabs: operator === '<<-' })
    } else {
      this.word()
    }
    return operator.startsWith('<') && (descriptor === '' || descriptor === '0') ? 'input' : 'other'
  }

  private hereDocument({ delimiter, quoted, stripsTabs }: HereDocument): void {
    let body = ''
    while (true) {
      if (this.ended) refuse()
      const written = this.bodyLine(!quoted)
      const line = stripsTabs ? written.replace(/^\t+/, '') : written
      if (line === delimiter) break
      // Some Bash versions end the document at a delimiter that a closing parenthesis follows.
      if (line.startsWith(delimiter) && line.includes(')')) refuse()
      body += `${line}\n`
    }
    if (!quoted) this.nested(body).template()
  }

  /** Read one line of a here-document without its line end, and the lines that a backslash joins to it. */
  private bodyLine(joins: boolean): string {
    let line = this.demand(/[^\n]*\n?/y).replace(/\n$/, '')
    while (joins && !this.ended && /(?<!\\)(?:\\\\)*\\$/.test(line)) {
      line = line.slice(0, -1) + this.demand(/[^\n]*\n?/y).replace(/\n$/, '')
    }
    return line
  }

  /**
   * Read one word; the text must have one here.
   * @param options - `patterns` tells whether `!(a|b)` is a pattern here; `argument` marks a word that cannot be an
   *   assignment.
   */
  private word({ patterns = true, argument = false } = {}): BashWord {
    const word = new BashWord()
    while (!this.ended) {
      const operator = patterns ? this.take(PATTERN_LIST) : undefined
      if (operator !== undefined) this.patternList(word, operator)
      else if (this.peek('<(') || this.peek('>(') || !WORD_END.test(this.char)) this.wordPart(word)
      else break
    }
    // Bash reads an array subscript up to its bracket, blanks and comment signs included.
    if (word.shape === '' || (!argument && word.shape !== '[' && OPEN_SUBSCRIPT.test(word.shape))) refuse()
    // A line continuation separates the descriptor from its operator only in the text.
    if (/[<>]/.test(this.char) && DETACHED_DESCRIPTOR.test(word.shape)) refuse()
    return word
  }

  /** Read one character, quoted string, expansion or process substitution of a word. */
  private wordPart(word: BashWord): void {
    const { char } = this
    if (this.peek('<(') || this.peek('>(')) {
      this.at += 2
      this.substitution()
      word.expansion(`${char}(...)`)
    } else if (char === '\'') {
      word.literal(this.singleQuoted(), true)
    } else if (this.peek('$\'')) {
      this.at++
      word.literal(this.ansiQuoted(), true)
    } else if (char === '"' || this.peek('$"')) {
      this.demand(/\$?"/y)
      this.doubleQuoted(word)
    } else if (char === '\\') {
      this.escaped(word)
    } else if (!this.expansion(word, false)) {
      word.literal(char, false)
      this.at++
    }
  }

  /** Read the rest of an extended pattern. It starts no command, whether or not the shell has such patterns enabled. */
  private patternList(word: BashWord, operator: string): void {
    this.enter()
    word.literal(operator, false)
    while (this.inside !== ')') {
      const nested = this.take(PATTERN_LIST)
      if (nested !== undefined) {
        this.patternList(word, nested)
      } else if (this.char === '|') {
        word.literal('|', false)
        this.at++
      } else if (this.char === '#' || WORD_END.test(this.char)) {
        refuse()
      } else {
        this.wordPart(word)
      }
    }
    word.literal(')', false)
    this.at++
    this.depth--
  }

  private escaped(word: BashWord): void {
    const next = this.source.charAt(this.at + 1)
    if (next === '') word.literal('\\', true)
    else if (next !== '\n') word.literal(next, true)
    this.at += 2
  }

  private singleQuoted(): string {
    const start = this.at
    const text = this.demand(/'[^']*'/y)
    this.sameLine(start)
    return text.slice(1, -1)
  }

  private ansiQuoted(): string {
    const start = this.at
    const text = this.demand(ANSI_STRING)
    this.sameLine(start)
    return decodeAnsi(text.slice(1, -1))
  }

  /** Read the rest of a double-quoted string into `word`. */
  private doubleQuoted(word: BashWord): void {
    const start = this.at
    word.literal('', true)
    while (this.inside !== '"') {
      if (this.char === '\\') {
        const next = this.source.charAt(this.at + 1)
        const escapes = /[$`"\\\n]/.test(next)
        if (next !== '\n') word.literal(escapes ? next : `\\${next}`, true)
        this.at += 2
      } else if (!this.expansion(word, true)) {
        word.literal(this.char, true)
        this.at++
      }
    }
    this.at++
    this.sameLine(start)
  }

  /**
   * Read a `$` or backquote and the expansion it starts, into `word`.
   * @returns `false`, without moving, when neither is here.
   */
  private expansion(word: BashWord, quoted: boolean): boolean {
    if (this.char === '`') {
      this.backquoted(quoted)
      word.expansion('$(...)', true)
      return true
    }
    if (this.char !== '$') return false
    if (this.peek('$((')) {
      this.at += 3
      this.arithmetic()
      word.expansion('$((...))')
    } else if (this.peek('$(')) {
      this.at += 2
      this.substitution()
      word.expansion('$(...)')
    } else if (this.peek('${')) {
      this.parameter(word, quoted)
    } else if (this.peek('$\\\n')) {
      refuse()
    } else if (this.peek('$[')) {
      this.at++
      this.oldArithmetic()
      word.expansion('$((...))')
    } else {
      const variable = this.take(VARIABLE)
      if (variable === undefined) {
        word.literal('$', quoted)
        this.at++
      } else {
        word.expansion(`\${${variable.slice(1)}}`)
      }
    }
    return true
  }

  /** Read the commands of a substitution up to its closing parenthesis. */
  private substitution(): void {
    const start = this.at
    const outer = this.pending
    this.pending = []
    this.wholeOperator()
    this.enter()
    this.list()
    this.depth--
    this.demand(/\)/y)
    if (this.pending.length > 0) refuse()
    this.pending = outer
    this.sameLine(start)
  }

  private backquoted(quoted: boolean): void {
    const start = this.at
    const text = this.demand(/`(?:[^`\\]|\\[^])*`/y).slice(1, -1)
    // Bash joins these lines before it reads the quotes and here-documents of the text.
    if (text.includes('\\\n')) refuse()
    this.sameLine(start)
    this.nested(text.replaceAll(quoted ? /\\([$`\\"])/g : /\\([$`\\])/g, '$1')).program()
  }

  /** Read `${…}`. */
  private parameter(word: BashWord, quoted: boolean): void {
    const start = this.at
    const name = this.demand(PARAMETER).slice(2)
    const operation = this.at
    const value = new BashWord()
    while (this.inside !== '}') {
      if (this.char === '\\') {
        this.at += 2
      } else if (this.char === '\'') {
        // Inside double quotes the operator decides whether a single quote is a quote.
        if (quoted) this.demand(PLAIN_QUOTED)
        else this.singleQuoted()
      } else if (!quoted && this.peek('$\'')) {
        this.at++
        this.ansiQuoted()
      } else if (this.char === '"') {
        this.at++
        this.doubleQuoted(value)
      } else if (!this.expansion(value, quoted)) {
        this.at++
      }
    }
    const rest = this.source.slice(operation, this.at).replaceAll('\\\n', '')
    this.at++
    this.sameLine(start)
    if (PROMPT_EXPANSION.test(rest)) refuse()
    word.expansion(`\${${name}}`)
  }

  /** Read `[…]` of the old arithmetic form `$[…]`. A shell without that form reads it as part of a word. */
  private oldArithmetic(): void {
    this.at++
    while (this.inside !== ']') {
      if (this.char === '[') this.oldArithmetic()
      else if (this.take(OLD_ARITHMETIC) === undefined && !this.expansion(new BashWord(), true)) refuse()
    }
    this.at++
  }

  /** Read an arithmetic expression up to its closing `))`. */
  private arithmetic(): void {
    const start = this.at
    const value = new BashWord()
    let open = 0
    while (open > 0 || this.inside !== ')') {
      // Quotes and escapes would need the shell's own matching of the closing parentheses.
      if (/['"\\]/.test(this.inside)) refuse()
      if (this.char === '(') open++
      if (this.char === ')') open--
      const from = this.at
      const counted = this.peek('${') || this.char === '`'
      if (!this.expansion(value, true)) this.at++
      // Bash counts these parentheses too, and reads the whole text as subshells when they do not match.
      if (counted && /[()]/.test(this.source.slice(from, this.at))) refuse()
    }
    this.demand(/\)\)/y)
    this.sameLine(start)
  }
}

/** Read a text with `found` receiving its commands; `undefined` when any part is outside the supported syntax. */
function read(source: string, found: BashCommand[]): Reader | undefined {
  const reader = new Reader(source, found, 0, [])
  try {
    reader.program()
  } catch (error: unknown) {
    /* v8 ignore next -- the reader raises no other error; a defect in it must not pass as a readable text */
    if (!(error instanceof UnsupportedSyntax)) throw error
    return undefined
  }
  return reader
}

/**
 * List the commands of a Bash text.
 * @param source - text that Bash would run.
 * @returns every command, including those inside compound commands, functions, substitutions and here-documents, or
 *   `undefined` when any part is outside the supported syntax.
 */
export function readBash(source: string): readonly BashCommand[] | undefined {
  const found: BashCommand[] = []
  return read(source, found) === undefined ? undefined : found
}

/**
 * Write a Bash text with a blank in place of each line end that follows `&&`, `||` or `|`, where it separates nothing.
 * @param source - text that Bash would run.
 * @returns the text, or `undefined` when any part is outside the supported syntax.
 */
export function joinBashLines(source: string): string | undefined {
  return read(source, [])?.joined()
}
