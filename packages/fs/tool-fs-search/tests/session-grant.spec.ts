/** What an approval for the session of one search covers, on this machine and on an execution host. */
import * as fsPromises from 'node:fs/promises'
import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ExecHostContext, ExecHostRegistry, ExecHostRunner, ExecHostValue } from '@deepseek-ai/dsh-exec-host'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import LocalSubprocessRuntime from '@deepseek-ai/dsh-subprocess-local'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime, { type ToolHostId, type ToolHostTarget } from '@deepseek-ai/dsh-tools'
import { callSessionGrant } from '@deepseek-ai/dsh-tools/pipeline'
import * as ToolFsSearch from '@deepseek-ai/dsh-tool-fs-search'

/** Both tools over real directories, with `link` pointing at `real`. */
async function setup(execHosts?: ExecHostRegistry) {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'dsh-search-scope-')))
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  for (const name of ['real', 'other', '~']) {
    await mkdir(path.join(root, name))
    await writeFile(path.join(root, name, 'a.ts'), 'needle\n')
  }
  const link = path.join(root, 'link')
  await symlink(path.join(root, 'real'), link, 'junction')
  provideWorkingDirectoryFixture(ctx, root)
  ctx.workingDirectory.canonical = async (named, _signal, cwd) => {
    try {
      return await realpath(path.resolve(cwd ?? root, named))
    } catch (_missing: unknown) {
      // The service reports a path that leads nowhere as undefined.
      return undefined
    }
  }
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(LocalSubprocessRuntime)
  if (execHosts !== undefined) ctx.provide('execHosts', execHosts)
  await ctx.plugin(ToolFsSearch, { sampleOverCapGlobResults: false })
  const grant = (name: string, args: object, { host, cwd = root }: { host?: ToolHostTarget; cwd?: string | null } = {}) =>
    callSessionGrant(ctx, {
      definition: ctx.tools.get(name), arguments: { pattern: 'needle', ...args }, signal: new AbortController().signal,
      ...cwd === null ? {} : { agent: { session: { header: { cwd } } } }, ...host === undefined ? {} : { host },
    } as never, 'Confirm')
  const relink = async () => {
    await rename(link, path.join(root, `old-${Math.random()}`))
    await symlink(path.join(root, 'other'), link, 'junction')
  }
  return { root, grant, relink }
}

/** Every value is a permission, and none equals `first`. */
function expectOthers(first: string | undefined, others: readonly (string | undefined)[]): void {
  expect(others).not.toContain(undefined)
  expect(others).not.toContain(first)
}

it.each(['glob', 'grep'])('gives one session permission to repeat a %s of the same files', async (name) => {
  const { root, grant, relink } = await setup()
  const first = await grant(name, { path: 'link' })
  expect(first).toEqual(expect.any(String))
  expect(await grant(name, { path: 'link' })).toBe(first)
  const others = [
    await grant(name, { path: 'link', pattern: 'other' }), await grant(name, { path: 'other' }), await grant(name, {}),
    await grant(name, { path: path.join(root, 'link') }, { cwd: path.join(root, 'other') }),
  ]
  await relink()
  others.push(await grant(name, { path: 'link' }))
  expectOthers(first, others)
  // ripgrep takes `~` as a name in the working directory.
  expect(await grant(name, { path: '~' })).toContain(JSON.stringify(path.join(root, '~')).slice(1, -1).replaceAll('\\', '\\\\'))
  expect(await grant(name, { path: 'missing' })).toBeUndefined()
  expect(await grant(name, { path: 'link' }, { cwd: null })).toBeUndefined()
})

it.each(['glob', 'grep'])('gives one session permission to repeat a %s of the same files on an execution host', async (name) => {
  const execHosts: ExecHostRegistry = {
    define: <A extends ExecHostValue, T>(fn: (args: A, host: ExecHostContext) => Promise<T>): ExecHostRunner<A, T> =>
      (_handle, args) => fn(args, { fs: fsPromises, path, cwd: process.cwd() } as never),
    handle: (id: string) => id, limits: { maxMessageBytes: 1024 },
  } as never
  const { root, grant, relink } = await setup(execHosts)
  const on = (cwd = root, machine = 'one'): { host: ToolHostTarget } =>
    ({ host: { id: brandString<ToolHostId>('build'), cwd, identify: () => Promise.resolve(machine) } })
  const first = await grant(name, { path: 'link' }, on())
  expect(first).toEqual(expect.any(String))
  expect(await grant(name, { path: 'link' }, on())).toBe(first)
  const others = [
    await grant(name, { path: 'link', pattern: 'other' }, on()), await grant(name, { path: 'other' }, on()), await grant(name, {}, on()),
    await grant(name, { path: path.join(root, 'link') }, on(path.join(root, 'other'))), await grant(name, { path: 'link' }, on(root, 'two')),
    await grant(name, {}, { host: { id: brandString<ToolHostId>('build'), identify: () => Promise.resolve('one') } }),
  ]
  await relink()
  others.push(await grant(name, { path: 'link' }, on()))
  expectOthers(first, others)
  expect(await grant(name, { path: 'missing' }, on())).toBeUndefined()
})

it('names no session permission for a search on an execution host that no service reaches', async () => {
  const { root, grant } = await setup()
  const host = { id: brandString<ToolHostId>('build'), cwd: root, identify: () => Promise.resolve('one') }
  expect(await grant('grep', {}, { host })).toBeUndefined()
})
