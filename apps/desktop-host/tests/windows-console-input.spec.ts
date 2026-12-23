import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installWindowsConsoleInput } from '../src/windows-console-input.ts'

const system = vi.hoisted(() => ({
  terminals: new Set<number>(), characterDevice: true, open: vi.fn<(path: string, flags: string) => number>(),
}))
vi.mock('node:fs', async importOriginal => ({
  ...await importOriginal<typeof import('node:fs')>(),
  fstatSync: () => ({ isCharacterDevice: () => system.characterDevice }),
  openSync: system.open,
}))
vi.mock('node:tty', async (importOriginal) => {
  const { EventEmitter } = await import('node:events')
  return {
    ...await importOriginal<typeof import('node:tty')>(),
    isatty: (descriptor: number) => system.terminals.has(descriptor),
    ReadStream: class extends EventEmitter {
      held = true
      constructor(readonly descriptor: number) { super() }
      ref(): void { this.held = true }
      unref(): void { this.held = false }
    },
  }
})

const CONSOLE = 7
const stdin = Object.getOwnPropertyDescriptor(process, 'stdin')!
beforeEach(() => {
  system.terminals = new Set([CONSOLE])
  system.characterDevice = true
  system.open.mockReset().mockReturnValue(CONSOLE)
})
afterEach(() => { Object.defineProperty(process, 'stdin', stdin) })

const current = (): unknown => Object.getOwnPropertyDescriptor(process, 'stdin')

it('reads the console when standard input is the null device', () => {
  installWindowsConsoleInput()
  expect(system.open).toHaveBeenCalledWith('\\\\.\\CONIN$', 'r+')
  expect(process.stdin).toMatchObject({ descriptor: CONSOLE })
})

it('lets the process exit while the console input is paused', () => {
  installWindowsConsoleInput()
  process.stdin.emit('pause')
  expect(process.stdin).toMatchObject({ held: false })
  process.stdin.emit('resume')
  expect(process.stdin).toMatchObject({ held: true })
})

it.each([
  ['a terminal', () => { system.terminals.add(0) }],
  ['a redirected file or pipe', () => { system.characterDevice = false }],
])('keeps standard input that is %s', (_name, arrange) => {
  arrange()
  installWindowsConsoleInput()
  expect(system.open).not.toHaveBeenCalled()
  expect(current()).toEqual(stdin)
})

it.each([
  ['cannot be opened', () => { system.open.mockImplementation(() => { throw new Error('ENXIO') }) }],
  ['is not a terminal', () => { system.terminals.delete(CONSOLE) }],
])('keeps standard input when the console %s', (_name, arrange) => {
  arrange()
  installWindowsConsoleInput()
  expect(current()).toEqual(stdin)
})
