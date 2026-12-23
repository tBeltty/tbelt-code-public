/** Give CLI commands the console's keyboard input in Electron's Windows Node mode. */

import { fstatSync, openSync } from 'node:fs'
import { isatty, ReadStream } from 'node:tty'

/**
 * Point `process.stdin` at the console when Windows started this process without it.
 *
 * Electron is a Windows GUI program. It receives redirected input, but standard input is the null device when a
 * person runs the command from a console, so an interactive command sees no terminal. Redirected files and pipes
 * stay as they are, and so does the null device when no console is attached.
 */
export function installWindowsConsoleInput(): void {
  if (isatty(0) || !fstatSync(0).isCharacterDevice()) return
  let descriptor: number
  try {
    descriptor = openSync(String.raw`\\.\CONIN$`, 'r+')
  } catch {
    // The open fails when no console is attached; the command then keeps its empty input.
    return
  }
  if (!isatty(descriptor)) return
  const input = new ReadStream(descriptor)
  // Node's own standard input stops reading while paused, so a command that finished with it can exit.
  input.on('pause', () => { input.unref() })
  input.on('resume', () => { input.ref() })
  Object.defineProperty(process, 'stdin', { configurable: true, enumerable: true, get: () => input })
}
