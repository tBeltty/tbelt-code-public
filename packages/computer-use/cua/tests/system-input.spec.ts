/** System-input approval timeout and CUA approvalTimeoutMs config schema tests. */
import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { SessionId } from '@deepseek-ai/dsh-session'
import UserQuestions, { type AskUserQuestionAnswer } from '@deepseek-ai/dsh-user-questions'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { CuaConfig } from '../src/index.ts'
import { SystemInputControl } from '../src/system-input.ts'
import type { CuaOperation } from '../src/types.ts'

describe('CuaConfig.approvalTimeoutMs', () => {
  it('defaults to 30 seconds and accepts a positive duration or false', () => {
    expect(CuaConfig({}).approvalTimeoutMs).toBe(30_000)
    expect(CuaConfig({ approvalTimeoutMs: 15_000 }).approvalTimeoutMs).toBe(15_000)
    expect(CuaConfig({ approvalTimeoutMs: false }).approvalTimeoutMs).toBe(false)
    for (const invalid of [0, -1, 1.5, 2_147_483_648, '30000', true]) {
      expect(() => CuaConfig({ approvalTimeoutMs: invalid } as Record<string, unknown>)).toThrow()
    }
  })
})

/** Mount a control whose questions `answer` settles. */
async function setup(sessionId: string) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  await ctx.plugin(UserQuestions)
  const { agent } = await ctx.agents.create({ sessionId: brandString<SessionId>(sessionId) })
  const answer = vi.fn<() => Promise<AskUserQuestionAnswer>>().mockResolvedValue(answered('Allow once'))
  ctx.on('user-questions/request', answer)
  const control = new SystemInputControl(ctx, true, 30_000)
  const input = async (request: CuaOperation) => {
    const route = control.resolve(agent, request)
    await route.prepare?.(new AbortController().signal)
    return route.useSystemInput
  }
  return { answer, input }
}

const answered = (label: string): AskUserQuestionAnswer => ({ answers: [{ id: 'cua-system-input', selected: [label] }] })
const press: CuaOperation = { method: 'pressKey', params: { appHandle: 'app', key: 'return', useSystemInput: true } }
const keyEvent = (key: string, direction: 'down' | 'up'): CuaOperation =>
  ({ method: 'sendKeyEvent', params: { appHandle: 'app', key, direction, useSystemInput: true } })

it('asks again after a system input approval times out without caching a denial', async () => {
  const { answer, input } = await setup('cua-system-input-timeout')
  answer.mockImplementationOnce(() => new Promise(() => {}))
  vi.useFakeTimers()
  try {
    const rejection = expect(input(press)).rejects.toMatchObject({
      name: 'NativeError',
      code: 'SYSTEM_INPUT_APPROVAL_TIMED_OUT',
    })
    await vi.advanceTimersByTimeAsync(30_000)
    await rejection
  } finally {
    vi.useRealTimers()
  }
  await expect(input(press)).resolves.toBe(true)
  expect(answer).toHaveBeenCalledTimes(2)
})

it('asks before each system input, also when it repeats an approved one', async () => {
  const { answer, input } = await setup('cua-system-input-repeat')
  for (let times = 1; times <= 3; times++) {
    await expect(input(press)).resolves.toBe(true)
    expect(answer).toHaveBeenCalledTimes(times)
  }
  answer.mockResolvedValueOnce(answered('Allow for this session'))
  await expect(input(press)).rejects.toMatchObject({ code: 'SYSTEM_INPUT_DENIED' })
  await expect(input(press)).rejects.toMatchObject({ code: 'SYSTEM_INPUT_DENIED' })
  expect(answer).toHaveBeenCalledTimes(4)
})

it('releases a key without a question only once and only after its approved press', async () => {
  const { answer, input } = await setup('cua-system-input-release')
  await input(keyEvent('shift', 'up'))
  expect(answer).toHaveBeenCalledTimes(1)
  await input(keyEvent('shift', 'down'))
  expect(answer).toHaveBeenCalledTimes(2)
  await expect(input(keyEvent('shift', 'up'))).resolves.toBe(true)
  expect(answer).toHaveBeenCalledTimes(2)
  await input(keyEvent('shift', 'up'))
  expect(answer).toHaveBeenCalledTimes(3)
  await input(keyEvent('shift', 'down'))
  await input(keyEvent('w', 'up'))
  expect(answer).toHaveBeenCalledTimes(5)
  answer.mockResolvedValueOnce(answered('Deny'))
  await expect(input(press)).rejects.toMatchObject({ code: 'SYSTEM_INPUT_DENIED' })
  await expect(input(keyEvent('shift', 'up'))).resolves.toBe(true)
})
