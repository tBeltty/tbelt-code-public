/** One connected page at a time has a refused message. */
import type { MessageId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { brandString } from '@deepseek-ai/dsh-brand'
import { Context } from '@deepseek-ai/cordis'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import TypertRegistry from '@deepseek-ai/dsh-typert-registry'
import { expect, it } from 'vitest'
import { RefusedMessageClaims } from '../src/refused-claims.ts'
import type { SessionClaimRefusedRequest } from '../src/types.ts'
import { createSessionTestController } from './test-remote.ts'

function request(session = 's1', message = 'm1'): SessionClaimRefusedRequest {
  return { sessionId: brandString<SessionId>(session), messageId: brandString<MessageId>(message) }
}

/** One page's open claim: its first answer, and the page closing. */
async function open(claims: RefusedMessageClaims, claim = request()) {
  const page = new AbortController()
  const stream = claims.claim(claim, page.signal)
  const first = await stream.next()
  return {
    granted: first.done === true ? undefined : first.value.granted,
    close: async () => { page.abort(); await stream.next() },
    next: () => stream.next(),
  }
}

it('gives a message to one page and frees it when that page closes', async () => {
  const claims = new RefusedMessageClaims()
  const first = await open(claims)
  const second = await open(claims)
  expect([first.granted, second.granted]).toEqual([true, false])
  // A denied claim ends, so it does not wait for the message.
  await expect(second.next()).resolves.toEqual({ done: true, value: undefined })

  await first.close()
  expect((await open(claims)).granted).toBe(true)
})

it('claims each message of each Session separately', async () => {
  const claims = new RefusedMessageClaims()
  for (const claim of [request(), request('s1', 'm2'), request('s2', 'm1')]) {
    expect((await open(claims, claim)).granted).toBe(true)
  }
})

it('frees the message when the page closed before its answer was read', async () => {
  const claims = new RefusedMessageClaims()
  const page = new AbortController()
  const stream = claims.claim(request(), page.signal)
  await stream.next()
  page.abort()
  await expect(stream.next()).resolves.toEqual({ done: true, value: undefined })
  expect((await open(claims)).granted).toBe(true)
})

it('serves claims through the Session Remote', async () => {
  const ctx = new Context()
  await ctx.plugin(TypertRegistry)
  await mountAgentLoopTestDependencies(ctx)
  const controller = await createSessionTestController(ctx, {
    defaultModelSelection: () => ({ provider: 'mock', model: 'm' }), cwd: '/workspace',
  })
  const page = new AbortController()
  const claims = controller.claimRefused(request(), page.signal)[Symbol.asyncIterator]()
  await expect(claims.next()).resolves.toEqual({ done: false, value: { granted: true } })
  page.abort()
  await expect(claims.next()).resolves.toEqual({ done: true, value: undefined })
  await ctx.fiber.dispose()
})
