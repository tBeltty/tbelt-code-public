/** Live spending figures of the notice: when they are read, what refreshes them, and how a change settles. */
import { afterEach, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SpendSummaryReading } from '@deepseek-ai/dsh-api-remotes/client'
import { TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { spendLimits } from '../src/client/chat/spend-limits.ts'

const SID = SessionId('s')
const contexts: Context[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
})

function reading(limitUsd: number): SpendSummaryReading {
  return {
    budgetSession: SID, session: { spentUsd: 5, unpricedCalls: 0, limitUsd },
    month: '2026-12', monthly: { spentUsd: 5, unpricedCalls: 0 },
  }
}

const ok = (value: SpendSummaryReading) => ({ ok: true as const, value })
const flush = () => new Promise<void>(resolve => setImmediate(resolve))

function bench(served = true) {
  const ctx = new Context()
  contexts.push(ctx)
  const summary = vi.fn(async (_session: SessionId): Promise<unknown> => ok(reading(5)))
  const changeLimit = vi.fn(async (_session: SessionId, _change: unknown): Promise<unknown> => ok(reading(10)))
  const remote = new TestRemote(ctx, served ? { spendBudget: { summary, changeLimit } } : {})
  const face = spendLimits(ctx)
  return { ctx, remote, summary, changeLimit, face, injected: face(SID), source: face(SID).hooks.spending }
}

it('reads only while a notice is mounted and again after each change or reconnect', async () => {
  const { ctx, remote, summary, source, face } = bench()
  await flush()
  expect(face(SID).hooks.spending).toBe(source)
  expect(summary).not.toHaveBeenCalled()
  expect(source.getSnapshot()).toBe('loading')

  const first = source.subscribe(() => {})
  const second = source.subscribe(() => {})
  await flush()
  expect(summary).toHaveBeenCalledExactlyOnceWith(SID)
  expect(source.getSnapshot()).toEqual(reading(5))

  summary.mockResolvedValue(ok(reading(7)))
  remote.emit('spend-budget/session-limits-changed', [])
  await flush()
  expect(source.getSnapshot()).toEqual(reading(7))
  remote.emit('settings/document-updated', ['spend-budget', 2])
  ctx.emit('connection/reset')
  await flush()
  expect(summary).toHaveBeenCalledTimes(4)

  first()
  second()
  remote.emit('spend-budget/session-limits-changed', [])
  expect(summary).toHaveBeenCalledTimes(4)
})

it('publishes the figures a change returns and drops an older read that answers late', async () => {
  const { summary, changeLimit, source, injected } = bench()
  await flush()
  const late = Promise.withResolvers<unknown>()
  summary.mockReturnValueOnce(late.promise)
  source.subscribe(() => {})
  await expect(injected.changeSpendLimit('session', 10)).resolves.toEqual(reading(10))
  late.resolve(ok(reading(5)))
  await flush()
  expect(source.getSnapshot()).toEqual(reading(10))
  await injected.changeSpendLimit('month', undefined)
  expect(changeLimit.mock.calls).toEqual([[SID, { scope: 'session', limitUsd: 10 }], [SID, { scope: 'month' }]])
})

it('reads again after a change without an answer, and keeps the figures when a read fails', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { remote, summary, changeLimit, source, injected } = bench()
  await flush()
  source.subscribe(() => {})
  await flush()
  changeLimit.mockRejectedValueOnce(new Error('connection lost'))
  summary.mockResolvedValueOnce(ok(reading(10)))
  await expect(injected.changeSpendLimit('session', 10)).resolves.toBeUndefined()
  await flush()
  expect(source.getSnapshot()).toEqual(reading(10))

  summary.mockResolvedValueOnce({ ok: false, error: {} })
  remote.emit('spend-budget/session-limits-changed', [])
  await flush()
  expect(source.getSnapshot()).toEqual(reading(10))
})

it('is unavailable without a served ledger or when the first read is refused', async () => {
  const absent = bench(false)
  absent.source.subscribe(() => {})
  expect(absent.source.getSnapshot()).toBe('unavailable')
  await expect(absent.injected.changeSpendLimit('session', 10)).resolves.toBeUndefined()

  const refused = bench()
  refused.summary.mockResolvedValue({ ok: false, error: {} })
  await flush()
  refused.source.subscribe(() => {})
  await flush()
  expect(refused.source.getSnapshot()).toBe('unavailable')
})
