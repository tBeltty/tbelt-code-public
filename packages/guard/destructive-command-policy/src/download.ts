/** Recognition of a line that runs what it downloads, such as `curl … | sh`. */

import { programName, shellSource } from './nested.ts'
import type { ShellToken } from './tokenize.ts'
import type { BashCommand } from './types.ts'
import { SHELLS, wrappedCommands } from './wrappers.ts'

const DOWNLOADERS: ReadonlySet<string> = new Set(['curl', 'wget', 'fetch', 'aria2c', 'http', 'https', 'xh'])
/** Programs that run the code they read from their input when no argument names a file or holds the code. */
const INTERPRETER = /^(?:python[\d.]*|pypy\d*|node|nodejs|deno|bun|perl|ruby|php|lua|osascript|tclsh|rscript)$/
/** Interpreter options that say nothing about where the code comes from. */
const INTERPRETER_SWITCHES = /^-[BEIOPsSuq]+$/
/** File names that stand for the input of the program that opens them. */
const INPUT_FILE = /^(?:-|\/dev\/stdin|\/dev\/fd\/0|\/proc\/self\/fd\/0)$/

/** The invocation that runs in the end when wrappers such as `sudo` and `env` stand before it. */
function unwrapped(words: readonly ShellToken[]): readonly ShellToken[] {
  const [inner] = wrappedCommands(words) ?? []
  return inner === undefined || inner.length === 0 ? words : unwrapped(inner)
}

function program(words: readonly ShellToken[]): string {
  return programName((words[0] as ShellToken).text)
}

/** Whether a command runs the code that it reads from its input. */
function runsInput(words: readonly ShellToken[]): boolean {
  const name = program(words)
  const args = words.slice(1)
  const opens = (file: ShellToken | undefined): boolean => file !== undefined && INPUT_FILE.test(file.text)
  if (name === 'source' || name === '.') return opens(args[0])
  if (SHELLS.has(name)) {
    const source = shellSource(args)
    return source.kind === 'script' ? opens(source.word) : source.kind !== 'command'
  }
  if (!INTERPRETER.test(name)) return false
  const operands = args.filter(({ text }) => !INTERPRETER_SWITCHES.test(text))
  return operands.length === 0 || opens(operands.find(({ text }) => INPUT_FILE.test(text) || !text.startsWith('-')))
}

/**
 * Whether a command runs code that another command of the same line downloads and hands to it as its input.
 * @param command - a command that `readBash` found.
 * @returns `true` when the code comes from a downloader.
 */
export function runsDownload(command: BashCommand): boolean {
  return runsInput(unwrapped(command.words)) && command.inInput.some(({ words }) => DOWNLOADERS.has(program(unwrapped(words))))
}
