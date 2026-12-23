/** Open `dsh terminal` from the packaged runtime in a pseudo-terminal, with an empty home directory. */

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

const START_TIMEOUT_MS = 60_000
const EXIT_TIMEOUT_MS = 20_000
const CTRL_D = '\u0004'

const [runtime, resourcesRuntime] = process.argv.slice(2)
assert.ok(runtime && resourcesRuntime, 'Pass the dsh directory and the external runtime directory')
const root = resolve(runtime)
const pty = createRequire(join(root, 'package.json'))('node-pty')
const home = mkdtempSync(join(tmpdir(), 'dsh-terminal-smoke-'))
const cwd = join(home, 'project')
mkdirSync(cwd)

const cli = [join(root, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js'), 'terminal']
// A Windows GUI executable needs a console-owning shell when launched inside ConPTY; its `node` launcher adds the flag.
const [executable, args] = process.platform === 'win32'
  ? [process.env.ComSpec, ['/d', '/c', 'node', ...cli]]
  : [process.execPath, ['--expose-internals', ...cli]]
const terminal = pty.spawn(executable, args, {
  cwd, cols: 200, rows: 40,
  env: {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1', DSH_DESKTOP_NODE_EXECUTABLE: process.execPath,
    HOME: home, USERPROFILE: home, DSH_HOME: join(home, '.tbelt-code'),
    LANG: 'en_US.UTF-8', LC_ALL: 'en_US.UTF-8', TERM: 'xterm-256color',
    PATH: `${join(resourcesRuntime, 'bin')}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`,
  },
})
let output = ''
let exit
let changed = () => {}
terminal.onData((data) => { output += data; changed() })
const exited = new Promise((resolveExit) => {
  terminal.onExit((event) => { exit = event; changed(); resolveExit() })
})

/** Wait for a condition on the output or the exit; the message carries what the terminal showed. */
async function until(done, timeout, expectation) {
  let timer
  const expired = new Promise((resolveTimer) => { timer = setTimeout(resolveTimer, timeout, 'expired') })
  try {
    while (!done()) {
      const next = new Promise((resolveNext) => { changed = resolveNext })
      const stopped = exit !== undefined || await Promise.race([next, expired]) === 'expired'
      if (stopped && !done()) {
        const state = exit === undefined ? 'still running' : `exited with ${String(exit.exitCode)}`
        assert.fail(`dsh terminal ${expectation} (${state}). It showed:\n${stripVTControlCharacters(output)}`)
      }
    }
  } finally {
    clearTimeout(timer)
  }
}

try {
  await until(() => stripVTControlCharacters(output).includes('New session'), START_TIMEOUT_MS, 'did not open a session')
  terminal.write(CTRL_D)
  await until(() => exit !== undefined, EXIT_TIMEOUT_MS, 'did not leave after Ctrl+D')
  assert.equal(exit.exitCode, 0, `dsh terminal left with ${String(exit.exitCode)}:\n${stripVTControlCharacters(output)}`)
  console.log('desktop runtime: dsh terminal opened a session and left')
} finally {
  // node-pty's Windows natural-exit event closes output but leaves its ConPTY worker owned by kill().
  if (exit === undefined || process.platform === 'win32') terminal.kill()
  await exited
  // Windows may release handles after the terminal exits.
  await rm(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 })
}
