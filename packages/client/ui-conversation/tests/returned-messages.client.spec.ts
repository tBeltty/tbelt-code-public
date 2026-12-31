// @vitest-environment jsdom
// Refused messages return to the draft once, after the text already there, and wait while the draft is not free.
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InboxState } from '@deepseek-ai/dsh-agent/types'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage } from '@deepseek-ai/dsh-llm/message'
import type { UserMessage } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DraftAttachmentId } from '../src/client/contract/input.ts'
import { SessionInputShell } from '../src/client/input/facade.ts'
import { ReturnedMessages, type ReturnedMessagesDeps } from '../src/client/input/returned-messages.ts'

const SESSION = brandString<SessionId>('s1')
const MARKS = `dsh.composer-returned.${SESSION}`
const IMAGE_DRAFT = brandString<DraftAttachmentId>('image-draft')

function message(text: string, attached = false): UserMessage {
  return createUserMessage({
    content: [
      ...attached ? [{ type: 'file' as const, attachment: { attachmentId: brandString<never>('sha256:a'), name: 'a.txt', bytes: 1 } }] : [],
      { type: 'text', text },
    ],
    source: { kind: 'user' },
  })
}

function inboxOf(...refused: UserMessage[]): InboxState {
  return { 'next-turn': [], 'next-step': [], ...refused.length === 0 ? {} : { refused } }
}

function makeShell(submit: () => Promise<{ kind: 'success' }> = () => Promise.resolve({ kind: 'success' })): SessionInputShell {
  return new SessionInputShell({
    actx: {} as never,
    defaultSink: submit,
    commandAttachments: { serialize: () => Promise.resolve([]), release: () => {}, unsupportedNotice: () => '' },
  })
}

function setup(overrides: Partial<ReturnedMessagesDeps> = {}, initial?: InboxState) {
  const shell = makeShell()
  const inbox = createSnapshotStore<InboxState | undefined>(initial)
  const restoreAttachments = vi.fn(() => Promise.resolve([IMAGE_DRAFT]))
  const releaseAttachments = vi.fn((_ids: readonly DraftAttachmentId[]) => {})
  const attachmentsUnavailable = vi.fn()
  const returned = new ReturnedMessages({
    sessionId: SESSION,
    inbox,
    draft: shell,
    attachmentsUnloaded: false,
    mayPrompt: () => true,
    claim: () => Promise.resolve(true),
    restoreAttachments,
    releaseAttachments,
    attachmentsUnavailable,
    ...overrides,
  })
  return { shell, inbox, returned, deps: { restoreAttachments, releaseAttachments, attachmentsUnavailable } }
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => { localStorage.clear() })
afterEach(() => { vi.restoreAllMocks() })

describe('returning refused messages', () => {
  it('keeps new text first, unchanged, and adds each message after an empty line', async () => {
    const { shell, inbox } = setup()
    shell.setDraft('newer thought')
    inbox.set(inboxOf(message('first refused'), message('second\nrefused')))
    await settle()
    expect(shell.snapshot.draft).toBe('newer thought\n\nfirst refused\n\nsecond\nrefused')
  })

  it('adds a message once however often the projection changes', async () => {
    const { shell, inbox } = setup()
    const refused = message('once')
    inbox.set(inboxOf(refused))
    inbox.set({ ...inboxOf(refused), 'next-turn': [message('queued')] })
    await settle()
    expect(shell.snapshot.draft).toBe('once')
  })

  it('waits for a command line to leave the draft', async () => {
    const { shell, inbox } = setup()
    shell.setDraft('/budget off')
    inbox.set(inboxOf(message('fix the build')))
    await settle()
    expect(shell.snapshot.draft).toBe('/budget off')
    shell.setDraft('')
    await settle()
    expect(shell.snapshot.draft).toBe('fix the build')
  })

  it('waits for a message being sent and keeps it apart from the returned one', async () => {
    const sent = Promise.withResolvers<{ kind: 'success' }>()
    const shell = makeShell(() => sent.promise)
    const { inbox } = setup({ draft: shell })
    shell.setDraft('being sent')
    shell.submit()
    expect(shell.snapshot.phase).toBe('sending')
    inbox.set(inboxOf(message('refused before')))
    await settle()
    expect(shell.snapshot.draft).toBe('being sent')
    sent.resolve({ kind: 'success' })
    await settle()
    expect(shell.snapshot.draft).toBe('refused before')
  })

  it('loads attachments once even when the draft refuses the message at first', async () => {
    const { shell, inbox, deps } = setup()
    shell.setDraft('/clear')
    inbox.set(inboxOf(message('with file', true)))
    await settle()
    expect(shell.snapshot.attachmentIds).toEqual([])
    shell.setDraft('typed since')
    await settle()
    expect(deps.restoreAttachments).toHaveBeenCalledOnce()
    expect(shell.snapshot).toMatchObject({ draft: 'typed since\n\nwith file', attachmentIds: [IMAGE_DRAFT] })
  })

  it('releases attachments of a message that never reached the draft', async () => {
    const waiting = setup()
    waiting.shell.setDraft('/clear')
    waiting.inbox.set(inboxOf(message('unloaded text'), message('with file', true)))
    await settle()
    waiting.returned.dispose()
    expect(waiting.deps.releaseAttachments.mock.calls).toEqual([[[]], [[]]])

    const held = setup()
    held.shell.setDraft('/clear')
    held.inbox.set(inboxOf(message('with file', true)))
    await settle()
    held.returned.dispose()
    expect(held.deps.releaseAttachments).toHaveBeenCalledWith([IMAGE_DRAFT])
  })

  it.each([true, false])('changes nothing when the Session closes while attachments load (loaded: %s)', async (loads) => {
    const loading = Promise.withResolvers<readonly DraftAttachmentId[]>()
    const { shell, inbox, deps, returned } = setup({ restoreAttachments: () => loading.promise })
    inbox.set(inboxOf(message('with file', true)))
    await settle()
    returned.dispose()
    if (loads) loading.resolve([IMAGE_DRAFT])
    else loading.reject(new Error('closed'))
    await settle()
    expect(shell.snapshot).toMatchObject({ draft: '', attachmentIds: [] })
    expect(deps.releaseAttachments.mock.calls.flat(2)).toEqual(loads ? [IMAGE_DRAFT] : [])
    expect(deps.attachmentsUnavailable).not.toHaveBeenCalled()
  })
})

describe('a message that belongs to another page', () => {
  it('leaves the draft alone and still returns the next message', async () => {
    const [theirs, ours] = [message('from another page', true), message('from this page')]
    const claim = vi.fn((claimed: UserMessage, _found: boolean) => Promise.resolve(claimed === ours))
    const { shell, inbox, deps } = setup({ claim }, inboxOf())
    inbox.set(inboxOf(theirs, ours))
    await settle()
    expect(shell.snapshot).toMatchObject({ draft: 'from this page', attachmentIds: [] })
    expect(deps.restoreAttachments).not.toHaveBeenCalled()
    expect(claim.mock.calls).toEqual([[theirs, false], [ours, false]])
  })

  it('tells a message found on opening from one refused later', async () => {
    const [early, late] = [message('early'), message('late')]
    const claim = vi.fn((_message: UserMessage, _found: boolean) => Promise.resolve(true))
    const { shell, inbox } = setup({ claim })
    inbox.set(inboxOf(early))
    inbox.set(inboxOf(early, late))
    await settle()
    expect(claim.mock.calls).toEqual([[early, true], [late, false]])
    expect(shell.snapshot.draft).toBe('early\n\nlate')
  })

  it('changes nothing when the Session closes before the answer', async () => {
    const answer = Promise.withResolvers<boolean>()
    const { shell, inbox, returned } = setup({ claim: () => answer.promise })
    inbox.set(inboxOf(message('fix the build')))
    returned.dispose()
    answer.resolve(true)
    await settle()
    expect(shell.snapshot.draft).toBe('')
  })
})

describe('returned message marks', () => {
  it('marks a message when its draft is saved, so a reload does not add it again', async () => {
    const { shell, inbox } = setup()
    const refused = message('saved later')
    inbox.set(inboxOf(refused))
    await settle()
    expect(localStorage.getItem(MARKS)).toBeNull()
    shell.bindDraftPersistence(() => {})
    shell.persistCurrentDraft()
    expect(JSON.parse(localStorage.getItem(MARKS)!)).toEqual({ [refused.id]: false })

    const claim = vi.fn(() => Promise.resolve(false))
    const reloaded = setup({ claim }, inboxOf(refused))
    await settle()
    // The claim only keeps other pages from returning it: this draft already has the text.
    expect(claim).toHaveBeenCalledExactlyOnceWith(refused, true)
    expect(reloaded.shell.snapshot.draft).toBe('')
    // The person sent another message, so the Host no longer lists this one.
    reloaded.inbox.set(inboxOf())
    expect(localStorage.getItem(MARKS)).toBeNull()
  })

  it('does not mark a message whose refusal ended before the draft was saved', async () => {
    const { shell, inbox } = setup()
    inbox.set(inboxOf(message('sent from another page')))
    await settle()
    inbox.set(inboxOf())
    shell.bindDraftPersistence(() => {})
    shell.persistCurrentDraft()
    expect(localStorage.getItem(MARKS)).toBeNull()
  })

  it('reports unloaded attachments only when no refused message brings them back', async () => {
    const plain = setup({ attachmentsUnloaded: true })
    expect(plain.deps.attachmentsUnavailable).toHaveBeenCalledOnce()

    const refused = message('with file', true)
    localStorage.setItem(MARKS, JSON.stringify({ [refused.id]: true }))
    const restored = setup({ attachmentsUnloaded: true })
    expect(restored.deps.attachmentsUnavailable).not.toHaveBeenCalled()
    restored.inbox.set(inboxOf(refused))
    await settle()
    expect(restored.shell.snapshot).toMatchObject({ draft: '', attachmentIds: [IMAGE_DRAFT] })
    expect(restored.deps.attachmentsUnavailable).not.toHaveBeenCalled()

    localStorage.setItem(MARKS, JSON.stringify({ [refused.id]: true }))
    const settled = setup({ attachmentsUnloaded: true }, inboxOf())
    expect(settled.deps.attachmentsUnavailable).toHaveBeenCalledOnce()
  })

  it.each(['null', '7', 'not json'])('starts without marks when storage holds %s', async (stored) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    localStorage.setItem(MARKS, stored)
    const { shell } = setup({}, inboxOf(message('returned')))
    await settle()
    expect(shell.snapshot.draft).toBe('returned')
    expect(errors).toHaveBeenCalledTimes(stored === 'not json' ? 1 : 0)
  })

  it('still returns the message when storage refuses the mark', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota') })
    const { shell, inbox } = setup()
    shell.bindDraftPersistence(() => {})
    inbox.set(inboxOf(message('returned')))
    await settle()
    expect(shell.snapshot.draft).toBe('returned')
    expect(errors).toHaveBeenCalledOnce()
  })
})
