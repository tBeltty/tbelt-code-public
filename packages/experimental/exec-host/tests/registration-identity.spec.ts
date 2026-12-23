/** The identity of the machine that a handle names: its registration and its current destination. */
import { PassThrough } from 'node:stream'
import { Context } from '@deepseek-ai/cordis'
import { expect, it, onTestFinished, vi } from 'vitest'
import { z } from 'zod'
import ExecHostRegistry, { type ExecHostChannel, type ExecHostTransport } from '../src/index.ts'
import { serveConnection } from '../src/daemon.ts'

const signal = new AbortController().signal

async function fixture() {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(ExecHostRegistry)
  const registry = ctx.execHosts
  const handle = registry.handle('build')
  const register = (transport: Partial<ExecHostTransport> = {}) => registry.register({ handle, displayName: 'Build host' }, {
    open: () => Promise.reject(new Error('unreachable')), ...transport,
  })
  return { registry, register, handle, identity: (lookup = signal) => registry.identity(handle, lookup) }
}

/** A daemon served in this process, reached at `destination`. */
function channel(destination: string): ExecHostChannel {
  const [toDaemon, toHost] = [new PassThrough(), new PassThrough()]
  const ended = serveConnection({ input: toDaemon, output: toHost, mechanisms: ['transport'], authTimeoutMs: 5000 })
  return { input: toHost, output: toDaemon, security: { kind: 'authenticated-transport' }, destination, ended, close: () => { toDaemon.end() } }
}

it('gives each registration of a handle its own identity', async () => {
  const { register, identity } = await fixture()
  expect(await identity()).toBeUndefined()
  const dispose = register()
  const first = await identity()
  expect(first).toMatch(/^[0-9a-f]{64}$/)
  expect(await identity()).toBe(first)
  dispose()
  expect(await identity()).toBeUndefined()
  register()
  expect(await identity()).toMatch(/^[0-9a-f]{64}$/)
  expect(await identity()).not.toBe(first)
})

it('follows the destination that the transport resolves, without its text', async () => {
  const { register, identity } = await fixture()
  const destination = vi.fn<NonNullable<ExecHostTransport['destination']>>().mockResolvedValue('me@one')
  register({ destination })
  const first = await identity()
  expect(first).toMatch(/^[0-9a-f]{64}$/)
  expect(await identity()).toBe(first)
  destination.mockResolvedValueOnce('me@two')
  expect(await identity()).not.toBe(first)
  destination.mockRejectedValueOnce(new Error('unknown host'))
  expect(await identity()).toBeUndefined()
})

it('identifies nothing when the registration ends during the lookup', async () => {
  const { register, identity } = await fixture()
  const pending = Promise.withResolvers<string>()
  const dispose = register({ destination: () => pending.promise })
  const looked = identity()
  dispose()
  register()
  pending.resolve('me@one')
  expect(await looked).toBeUndefined()
})

it('uses the destination that the open connection reached', async () => {
  const { registry, handle, register, identity } = await fixture()
  let current = 'me@one'
  const opened = Promise.withResolvers<ExecHostChannel>()
  register({ destination: () => Promise.resolve(current), open: () => opened.promise })
  const first = await identity()
  const ran = registry.define(async () => 'done', { result: z.string() })(handle, null, { signal })
  const cancelled = new AbortController()
  const waiting = identity(cancelled.signal)
  cancelled.abort()
  expect(await waiting).toBeUndefined()
  opened.resolve(channel('me@one'))
  expect(await ran).toBe('done')
  current = 'me@two'
  expect(await identity()).toBe(first)
})
