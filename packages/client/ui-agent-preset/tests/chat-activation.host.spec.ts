/** Chat visibility follows committed use while the profile has no explicit preference. */
import type { Context } from '@deepseek-ai/cordis'
import { agentEvents } from '@deepseek-ai/dsh-agent'
import { expect, it, onTestFinished, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import {
  SESSION_FORMAT_VERSION, SessionLogOffset, type SessionEventMap, type SessionEventType, type SessionHeader, type SessionId,
} from '@deepseek-ai/dsh-session'
import type { ReadonlySessionData } from '@deepseek-ai/dsh-session-data'
import { agentOn, contribution, declare, harness, liveRegistries } from '../../../preset/agent-preset-registry/tests/harness.ts'
import { liveConfig, omitsGeneratedPage } from '../../../settings/settings/tests/live-config.ts'
import * as HostPlugin from '../src/index.ts'

async function mount(ctx: Context) {
  onTestFinished(() => ctx.fiber.dispose())
  const live = await liveConfig(ctx, HostPlugin)
  const entry = live.entry.options.id
  const update = vi.fn(async (_entry: string, patch: Record<string, unknown>, _revision: number) => {
    await live.update(patch)
  })
  ctx.provide('settings', {
    configure: () => () => {},
    describe: () => [{ ns: entry, revision: 7 }],
    update,
  } as never)
  await ctx.fiber.await()
  const enabled = () => (live.fiber.effectiveConfig as HostPlugin.Config).chatEnabled.get()
  return { live, entry, update, enabled }
}

it('keeps its own instance off the generated Settings pages', () => omitsGeneratedPage(async ctx => (await liveConfig(ctx, HostPlugin)).fiber))

it('retries a failed Chat session preference on the next committed Chat selection', async () => {
  const ctx = await harness()
  const { live, update, entry, enabled } = await mount(ctx)
  await declare(ctx, contribution('standard'))
  await declare(ctx, contribution('chat'))
  const blank = await agentOn(ctx, 'blank')
  await ctx.agentPresets.resolve('chat')
  await ctx.agentPresets.select(blank, 'standard')
  expect(enabled()).toBeUndefined()
  expect(update).not.toHaveBeenCalled()

  const error = new Error('profile is read-only')
  update.mockRejectedValueOnce(error)
  const chat = await ctx.agents.create({ meta: { agentPreset: 'chat' } })
  expect(ctx.agentPresets.presetForSession(chat.agent.session)).toBe('chat')
  await vi.waitFor(() => { expect(live.fiber.ctx.logger.buffer.some(line => line.args.includes(error))).toBe(true) })
  expect(update).toHaveBeenCalledExactlyOnceWith(entry, { chatEnabled: true }, 7)
  expect(enabled()).toBeUndefined()

  await ctx.agentPresets.select(blank, 'chat')
  await vi.waitFor(() => { expect(enabled()).toBe(true) })
  expect(update).toHaveBeenCalledTimes(2)
  expect(ctx.agentPresets.defaultId).toBe('standard')
})

it('offers an imported conversation on resume only and remembers an explicit opt-out', async () => {
  const ctx = await harness()
  const { live, update, enabled } = await mount(ctx)
  const { agent } = await ctx.agents.create()
  const events = agentEvents(ctx, agent)
  await events.serial('agent/created', { source: 'resume' })
  agent.session.append('turn/start', { turn: 1 })
  agent.session.append('turn/end', {
    turn: 1, reason: { kind: 'error', error: { code: 'DEEPSEEK_EXPORT_NO_REPLY', message: 'No reply' } },
  })
  await events.serial('agent/created', { source: 'startup' })
  expect(update).not.toHaveBeenCalled()
  await events.serial('agent/created', { source: 'resume' })
  await vi.waitFor(() => { expect(enabled()).toBe(true) })
  expect(ctx.agentPresets.presetForSession(agent.session)).toBeNull()

  await live.update({ chatEnabled: false })
  await events.serial('agent/created', { source: 'resume' })
  await declare(ctx, contribution('chat'))
  await ctx.agents.create({ meta: { agentPreset: 'chat' } })
  expect(enabled()).toBe(false)
  expect(update).toHaveBeenCalledTimes(1)
})

it('leaves a resumed SDK request and a recorded non-Chat session alone', async () => {
  const ctx = await harness()
  const { update } = await mount(ctx)
  const sdk = await ctx.agents.create()
  sdk.agent.session.append('turn/start', { turn: 1 })
  sdk.agent.session.append('request/header', {
    reason: 'initial', header: { config: { provider: 'fixture', model: 'fixture' } },
  })
  await agentEvents(ctx, sdk.agent).serial('agent/created', { source: 'resume' })
  const other = await ctx.agents.create({ meta: { agentPreset: 'standard' } })
  other.agent.session.append('turn/start', { turn: 1 })
  await agentEvents(ctx, other.agent).serial('agent/created', { source: 'resume' })
  expect(update).not.toHaveBeenCalled()
})

it('leaves a named chat override available without saving a built-in preference', async () => {
  const ctx = await harness()
  const { enabled, update } = await mount(ctx)
  await declare(ctx, { ...contribution('chat'), name: 'My mode' })
  await ctx.agents.create({ meta: { agentPreset: 'chat' } })
  const { agent } = await ctx.agents.create()
  await ctx.agentPresets.select(agent, 'chat')
  expect(enabled()).toBeUndefined()
  expect(update).not.toHaveBeenCalled()
})

it('skips a missing settings entry and stops observing Chat after unload', async () => {
  const ctx = await harness()
  const { live, update } = await mount(ctx)
  await declare(ctx, contribution('chat'))
  vi.spyOn(ctx.settings, 'describe').mockReturnValueOnce([])
  await ctx.agents.create({ meta: { agentPreset: 'chat' } })
  expect(update).not.toHaveBeenCalled()
  await live.fiber.dispose()
  await ctx.agents.create({ meta: { agentPreset: 'chat' } })
  expect(update).not.toHaveBeenCalled()
})

type LogEntry = { [T in SessionEventType]: { readonly type: T; readonly data: SessionEventMap[T] } }[SessionEventType]
type Row = { readonly ver: number; readonly seq: number; readonly val: unknown }

/** A stored Session: its header fields, its cached projection rows, and its log. An `Error` log cannot be read. */
interface StoredSession {
  readonly created?: string
  readonly origin?: 'subagent'
  readonly cached?: Readonly<Record<string, Row>>
  readonly log?: readonly LogEntry[] | Error
}

const turn: readonly LogEntry[] = [
  { type: 'turn/start', data: { turn: 1 } },
  { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { code: 'DEEPSEEK_EXPORT_NO_REPLY', message: 'No reply' } } } },
]
const selectedChat: LogEntry = { type: 'agent-preset/selected', data: { agentPreset: 'chat' } }
const request: LogEntry = {
  type: 'request/header', data: { reason: 'initial', header: { config: { provider: 'fixture', model: 'fixture' } } },
}
const presetRow = (val: string | null): Record<string, Row> => ({ agentPreset: { ver: 1, seq: 1, val } })
const cachedRows = (lastTurn: number, lastUsed: { provider: string; model: string } | null): Record<string, Row> => ({
  ...presetRow(null),
  modelSelection: { ver: 3, seq: 1, val: { lastUsed, pending: null } },
  turnBoundary: { ver: 2, seq: 1, val: { openTurnStartSeq: null, lastStepStartSeq: null, lastStepBoundary: null, lastTurn } },
})

function store(ctx: Context, sessions: readonly StoredSession[]) {
  const headers = sessions.map((session, index): SessionHeader => ({
    version: SESSION_FORMAT_VERSION, id: brandString<SessionId>(`stored-${index}`), createdAt: index, isSeeded: false, delegationDepth: 0,
    ...session.created === undefined ? {} : { agentPreset: session.created },
    ...session.origin === undefined ? {} : { origin: session.origin },
  }))
  const stored = (id: SessionId) => sessions[headers.findIndex(header => header.id === id)]!
  const list = vi.fn(async (_options: { signal: AbortSignal }) => headers.map(header => ({ header, revision: 'r' })))
  const open = vi.fn(async (id: SessionId, _access: string, _options: { signal: AbortSignal }) => {
    const log = stored(id).log ?? []
    if (log instanceof Error) throw log
    return {
      header: headers.find(header => header.id === id)!,
      inheritedEventCount: SessionLogOffset(0),
      read: async () => ({ events: log.map((entry, seq) => ({ ...entry, seq, time: seq })), eventState: 'detached' }),
      close: async () => {},
    }
  })
  const checkpointStored = vi.fn(async (_data: ReadonlySessionData) => {})
  ctx.provide('sessionProjectionCache', {
    checkpointRowsFor: () => undefined,
    checkpointRowsForHeader: (header: SessionHeader, options: unknown) => {
      expect(options).toEqual({ acceptLowerFormatVersion: true })
      return stored(header.id).cached
    },
    checkpointStored,
  } as never)
  ctx.provide('sessionPersistence', {
    list, open,
    create: async () => ({ append: async () => {}, flush: async () => {}, close: async () => {} }),
  } as never)
  return { list, open, checkpointStored }
}

it.each<{ name: string; sessions: readonly StoredSession[]; reads: number }>([
  { name: 'created in Chat', sessions: [{ created: 'standard' }, { created: 'chat' }], reads: 0 },
  { name: 'switched to Chat after creation', sessions: [{ created: 'standard', cached: presetRow('chat') }], reads: 0 },
  { name: 'switched to Chat and has no cached projections', sessions: [{ created: 'standard', log: [selectedChat, ...turn] }], reads: 1 },
  { name: 'imported', sessions: [{ cached: cachedRows(1, null) }], reads: 0 },
  { name: 'imported and has no cached projections', sessions: [{ log: turn }], reads: 1 },
  { name: 'imported by a release that cached fewer projections', sessions: [{ cached: presetRow(null), log: turn }], reads: 1 },
  { name: 'imported and stored after a damaged one', sessions: [{ log: new Error('damaged') }, { log: turn }], reads: 2 },
])('keeps offering Chat after an update when a stored conversation was $name', async ({ sessions, reads }) => {
  const ctx = await harness()
  const { open } = store(ctx, sessions)
  const { enabled, update } = await mount(ctx)
  await vi.waitFor(() => { expect(enabled()).toBe(true) })
  expect(update).toHaveBeenCalledOnce()
  expect(open).toHaveBeenCalledTimes(reads)
  for (const [, access] of open.mock.calls) expect(access).toBe('read')
})

it('keeps offering Chat after an update when it is the saved default', async () => {
  const ctx = await harness({ live: true })
  await liveRegistries.get(ctx)!.update({ selectedDefault: 'chat' })
  const { list } = store(ctx, [])
  const { enabled } = await mount(ctx)
  await vi.waitFor(() => { expect(enabled()).toBe(true) })
  expect(list).not.toHaveBeenCalled()
})

it('leaves Chat hidden when no stored conversation uses it, and reads only the logs the cache does not answer for', async () => {
  const ctx = await harness()
  const { open, checkpointStored } = store(ctx, [
    {},
    { created: 'standard' },
    { created: 'chat', cached: presetRow('standard') },
    { cached: cachedRows(0, null), log: new Error('not read') },
    { cached: cachedRows(1, { provider: 'fixture', model: 'fixture' }), log: new Error('not read') },
    { log: [turn[0]!, request, turn[1]!] },
    { origin: 'subagent', log: new Error('not read') },
  ])
  const { live, enabled, update } = await mount(ctx)
  await vi.waitFor(() => { expect(checkpointStored).toHaveBeenCalledTimes(3) })
  await ctx.fiber.await()
  expect(open.mock.calls.map(([id]) => id)).toEqual(['stored-0', 'stored-1', 'stored-5'])
  // The next start finds these projections in the cache.
  expect(checkpointStored.mock.calls.map(([data]) => data.header.id)).toEqual(['stored-0', 'stored-1', 'stored-5'])
  expect(update).not.toHaveBeenCalled()
  expect(enabled()).toBeUndefined()
  expect(live.fiber.ctx.logger.buffer.some(line => line.type === 'warn')).toBe(false)
})

it('reports a stored conversation it cannot read and leaves Chat hidden', async () => {
  const ctx = await harness()
  const first = new Error('damaged first')
  store(ctx, [{ log: first }, { log: new Error('damaged second') }, {}])
  const { live, update } = await mount(ctx)
  await vi.waitFor(() => { expect(live.fiber.ctx.logger.buffer.filter(line => line.type === 'warn')).toHaveLength(1) })
  expect(live.fiber.ctx.logger.buffer.some(line => line.args.includes(first))).toBe(true)
  expect(update).not.toHaveBeenCalled()
})

it('stops reading stored conversations when the plugin unloads', async () => {
  const ctx = await harness()
  const { open, checkpointStored } = store(ctx, [{ log: turn }, { log: turn }])
  const pending = Promise.withResolvers<never>()
  open.mockImplementationOnce(() => pending.promise)
  const { live, update } = await mount(ctx)
  await vi.waitFor(() => { expect(open).toHaveBeenCalledOnce() })
  await live.fiber.dispose()
  expect(open.mock.lastCall?.[2].signal.aborted).toBe(true)
  const failure = new Error('stopped')
  pending.reject(failure)
  await pending.promise.catch(() => {})
  await new Promise<void>((resolve) => { setImmediate(resolve) })
  expect(open).toHaveBeenCalledOnce()
  expect(checkpointStored).not.toHaveBeenCalled()
  expect(update).not.toHaveBeenCalled()
  expect(ctx.logger.buffer.some(line => line.args.includes(failure))).toBe(false)
})

it('does not read the stored conversations once Chat has an explicit choice', async () => {
  const ctx = await harness()
  const { list } = store(ctx, [{ created: 'chat' }])
  onTestFinished(() => ctx.fiber.dispose())
  const live = await liveConfig(ctx, HostPlugin, { chatEnabled: false })
  ctx.provide('settings', { configure: () => () => {} } as never)
  await ctx.fiber.await()
  expect(list).not.toHaveBeenCalled()
  expect((live.fiber.effectiveConfig as HostPlugin.Config).chatEnabled.get()).toBe(false)
})

it('reports a failed look at the stored conversations and still observes new use', async () => {
  const ctx = await harness()
  const error = new Error('storage is unavailable')
  store(ctx, []).list.mockRejectedValueOnce(error)
  const { live, enabled } = await mount(ctx)
  await vi.waitFor(() => { expect(live.fiber.ctx.logger.buffer.some(line => line.args.includes(error))).toBe(true) })
  await declare(ctx, contribution('chat'))
  await ctx.agents.create({ meta: { agentPreset: 'chat' } })
  await vi.waitFor(() => { expect(enabled()).toBe(true) })
})

it.each(['answers', 'fails'])('drops the look at the stored conversations when the plugin unloads before it %s', async (settlement) => {
  const ctx = await harness()
  const pending = Promise.withResolvers<{ header: SessionHeader; revision: string }[]>()
  const { list } = store(ctx, [{ created: 'chat' }])
  const headers = await list({ signal: new AbortController().signal })
  list.mockImplementationOnce(() => pending.promise)
  const { live, update } = await mount(ctx)
  await vi.waitFor(() => { expect(list).toHaveBeenCalledTimes(2) })
  await live.fiber.dispose()
  expect(list.mock.lastCall?.[0].signal.aborted).toBe(true)
  const failure = new Error('stopped')
  if (settlement === 'answers') pending.resolve(headers)
  else pending.reject(failure)
  await pending.promise.catch(() => {})
  await Promise.resolve()
  expect(update).not.toHaveBeenCalled()
  expect(ctx.logger.buffer.some(line => line.args.includes(failure))).toBe(false)
})
