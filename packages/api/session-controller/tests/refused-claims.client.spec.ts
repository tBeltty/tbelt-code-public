// @vitest-environment jsdom
/** Which page returns a refused message, with several pages connected to one Host. */
import { RemoteStream, RemoteStreamCarrierError, type RemoteStreamOptions } from '@deepseek-ai/dsh-api-gateway/client'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { createUserMessage } from '@deepseek-ai/dsh-llm/message'
import type { UserMessage } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ClientRefusedClaims } from '../src/client/sessions/refused-claims.ts'
import { SentPrompts } from '../src/client/sessions/sent-prompts.ts'
import { RefusedMessageClaims } from '../src/refused-claims.ts'
import type { SessionClaimRefusedFrame, SessionClaimRefusedRequest, SessionRequestId } from '../src/types.ts'

const SESSION = brandString<SessionId>('s1')
const REQUEST = brandString<SessionRequestId>('request-1')

type ClaimMethod = (request: SessionClaimRefusedRequest, signal: AbortSignal) => AsyncIterable<SessionClaimRefusedFrame>

/** One page: its own tab record and claims over the shared Host. */
function page(claimRefused: ClaimMethod, ...sent: SessionRequestId[]) {
  sessionStorage.clear()
  const prompts = new SentPrompts()
  for (const id of sent) prompts.add(id)
  const generation = createSnapshotStore(brandString<never>('generation-1'))
  const remote = {
    $stream: <Item>(options: RemoteStreamOptions<Item>) => new RemoteStream<Item>({ generation }, options),
    session: { claimRefused },
  }
  return new ClientRefusedClaims(SESSION, remote, prompts)
}

function host(): ClaimMethod {
  const claims = new RefusedMessageClaims()
  return (request, signal) => claims.claim(request, signal)
}

function refused(rpcId?: SessionRequestId): UserMessage {
  return createUserMessage({
    content: [{ type: 'text', text: 'fix the build' }],
    source: rpcId === undefined ? { kind: 'user' } : { kind: 'user', rpcId },
  })
}

beforeEach(() => { sessionStorage.clear() })
afterEach(() => { vi.restoreAllMocks() })

it('returns a message to the page that sent it and not to another open page', async () => {
  const claimRefused = host()
  const other = page(claimRefused)
  const sender = page(claimRefused, REQUEST)
  const message = refused(REQUEST)
  expect(await Promise.all([other.claim(message, false), sender.claim(message, false)])).toEqual([false, true])
  // Opening the Session again in the other page changes nothing while the sender is connected.
  expect(await other.claim(message, true)).toBe(false)
  expect(await sender.claim(message, true)).toBe(true)
  await sender.dispose()
})

it('gives the message to the first page that opens the Session once the sender is gone', async () => {
  const claimRefused = host()
  const message = refused(REQUEST)
  const sender = page(claimRefused, REQUEST)
  await sender.claim(message, false)
  await sender.dispose()
  const pages = [page(claimRefused), page(claimRefused)]
  expect(await Promise.all(pages.map(item => item.claim(message, true)))).toEqual([true, false])
  await Promise.all(pages.map(item => item.dispose()))
})

it('gives a message no page sent to one of the open pages', async () => {
  const claimRefused = host()
  const pages = [page(claimRefused), page(claimRefused)]
  const message = refused()
  expect(await Promise.all(pages.map(item => item.claim(message, false)))).toEqual([true, false])
  await Promise.all(pages.map(item => item.dispose()))
})

it('frees a message once the Host stops listing it', async () => {
  const claimRefused = host()
  const [first, second] = [refused(), refused()]
  const holder = page(claimRefused)
  await holder.claim(first, true)
  await holder.claim(second, true)
  holder.retain([second])
  const next = page(claimRefused)
  await vi.waitFor(async () => { expect(await next.claim(first, true)).toBe(true) })
  expect(await next.claim(second, true)).toBe(false)
  await Promise.all([holder.dispose(), next.dispose()])
})

it('claims again after the connection drops', async () => {
  const lost = Promise.withResolvers<never>()
  const held = host()
  let opened = 0
  const holder = page(async function* (request, signal) {
    opened++
    if (opened > 1) {
      yield* held(request, signal)
      return
    }
    yield { granted: true }
    await lost.promise
  })
  const message = refused()
  expect(await holder.claim(message, true)).toBe(true)
  lost.reject(new RemoteStreamCarrierError('connection lost'))
  await vi.waitFor(() => { expect(opened).toBe(2) })
  expect(await page(held).claim(message, true)).toBe(false)
  await holder.dispose()
})

it('reports a claim the Host refuses and asks again when the Session is reopened', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const held = host()
  let refusals = 1
  const claims = page(async function* (request, signal) {
    if (refusals-- > 0) throw new Error('not allowed')
    yield* held(request, signal)
  })
  const message = refused()
  expect(await claims.claim(message, true)).toBe(false)
  expect(errors).toHaveBeenCalledOnce()
  expect(await claims.claim(message, true)).toBe(true)
  await claims.dispose()
})

it('recognizes its prompts after a reload and forgets the ones that settled', () => {
  const [kept, settled] = [REQUEST, brandString<SessionRequestId>('request-2')]
  const before = new SentPrompts()
  before.add(kept)
  before.add(settled)
  before.delete(settled)
  before.delete(settled)
  const reloaded = new SentPrompts()
  expect([reloaded.has(kept), reloaded.has(settled)]).toEqual([true, false])
})

it.each(['not json', '7', '[1]'])('starts without sent prompts when the tab stores %s', (stored) => {
  sessionStorage.setItem('dsh.sent-prompts', stored)
  const prompts = new SentPrompts()
  prompts.add(REQUEST)
  expect(prompts.has(REQUEST)).toBe(true)
  expect(sessionStorage.getItem('dsh.sent-prompts')).toBe(JSON.stringify([REQUEST]))
})

it('keeps sent prompts in memory when the browser denies or lacks storage', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const denied = vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new Error('denied') })
  const blocked = new SentPrompts()
  blocked.add(REQUEST)
  expect(blocked.has(REQUEST)).toBe(true)
  denied.mockRestore()

  vi.stubGlobal('window', undefined)
  const terminal = new SentPrompts()
  vi.unstubAllGlobals()
  terminal.add(REQUEST)
  expect(terminal.has(REQUEST)).toBe(true)
  expect(errors).not.toHaveBeenCalled()

  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
  const full = new SentPrompts()
  full.add(REQUEST)
  expect(full.has(REQUEST)).toBe(true)
  expect(errors).toHaveBeenCalledOnce()
})
