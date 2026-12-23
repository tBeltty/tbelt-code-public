/**
 * Gives a Session's refused messages back to its text box. The `inbox`
 * projection lists a message a policy refused, such as one stopped by a
 * spending limit, until the person sends another one. Only the page that
 * claims the message adds it to its draft, and only once; a local mark keeps a
 * reload from adding it again to a draft that was already saved with it.
 */
import type { InboxState } from '@deepseek-ai/dsh-agent/types'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { MessageId, UserMessage } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DraftAttachmentId } from '../contract/input.ts'

/** Per-Session record of the refused messages the saved draft already received. */
const RETURNED_MARK_PREFIX = 'dsh.composer-returned'

/** Draft operations the return uses; the Session's input shell satisfies them. */
export interface ReturnedMessageDraft {
  /** Notifies when the draft may accept a message it refused before. */
  readonly state: Pick<ObservableSnapshot<unknown>, 'subscribe'>
  /** Add one message and its attachments; false leaves the draft unchanged. */
  returnMessage(text: string, attachments: readonly DraftAttachmentId[]): boolean
  /** Run once the draft that now holds the message is saved. */
  whenDraftSaved(saved: () => void): void
}

/** Everything one Session's return needs. */
export interface ReturnedMessagesDeps {
  readonly sessionId: SessionId
  readonly inbox: ObservableSnapshot<InboxState | undefined>
  readonly draft: ReturnedMessageDraft
  /** Whether a page unload discarded the attachments of the saved draft. */
  readonly attachmentsUnloaded: boolean
  /** Whether this page may send to the Session; a page that only reads it leaves its draft alone. */
  mayPrompt(): boolean
  /**
   * Claim a message for this page.
   * @param message - refused message.
   * @param found - whether it was already refused when this page opened the Session.
   * @returns false when it belongs to another page.
   */
  claim(message: UserMessage, found: boolean): Promise<boolean>
  /** Register the message's stored attachments as draft attachments; rejects when they cannot be read. */
  restoreAttachments(message: UserMessage): Promise<readonly DraftAttachmentId[]>
  /** Free attachments restored for a draft that no longer exists. */
  releaseAttachments(ids: readonly DraftAttachmentId[]): void
  /** Tell the person that attachments of the draft are gone. */
  attachmentsUnavailable(): void
}

interface WaitingMessage {
  readonly message: UserMessage
  /** Empty when the saved draft already holds the text and only the attachments are missing. */
  readonly text: string
  /** Whether the message was already refused when this page opened the Session. */
  readonly found: boolean
  /** Set once this page has the message; a message the saved draft already holds is its own. */
  claimed?: true
  /** Absent until loaded, so a draft that refuses the message does not load them twice. */
  attachments?: readonly DraftAttachmentId[]
}

/** Read one Session's marks: refused message id to whether it had attachments. */
function readMarks(sessionId: SessionId): Map<MessageId, boolean> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(`${RETURNED_MARK_PREFIX}.${sessionId}`) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return new Map()
    return new Map(Object.entries(stored).map(([id, attachments]) => [id as MessageId, attachments === true]))
  } catch (error) {
    console.error('conversation returned message marks could not be read; a reload may add a message twice', error)
    return new Map()
  }
}

/** Store one Session's marks, removing the entry when none remain. */
function writeMarks(sessionId: SessionId, marks: ReadonlyMap<MessageId, boolean>): void {
  const key = `${RETURNED_MARK_PREFIX}.${sessionId}`
  try {
    if (marks.size === 0) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(Object.fromEntries(marks)))
  } catch (error) {
    console.error('conversation returned message marks could not be saved; a reload may add a message twice', error)
  }
}

function hasAttachments(message: UserMessage): boolean {
  return message.content.some(block => block.type === 'image' || block.type === 'file')
}

/** Adds one Session's refused messages to its draft, oldest first. */
export class ReturnedMessages {
  /** Read from storage when first needed; most Sessions never refuse a message. */
  private storedMarks: Map<MessageId, boolean> | undefined
  private readonly seen = new Set<MessageId>()
  private readonly waiting: WaitingMessage[] = []
  private readonly stops: readonly (() => void)[]
  private returning = false
  /** Whether the projection's first value has arrived; messages refused later arrived while this page was open. */
  private opened = false
  private disposed = false
  /** Whether the page unload still has to be reported or repaired. */
  private unloadUnsettled: boolean

  /** @param deps - Session identity, projection, draft, and attachment operations. */
  constructor(private readonly deps: ReturnedMessagesDeps) {
    this.unloadUnsettled = deps.attachmentsUnloaded
    this.stops = [
      deps.inbox.subscribe(() => { this.receive() }),
      // The draft notifies from inside editor updates, which must finish before another edit.
      deps.draft.state.subscribe(() => { if (this.waiting.length > 0) queueMicrotask(() => { void this.deliver() }) }),
    ]
    this.receive()
  }

  private get marks(): Map<MessageId, boolean> {
    return this.storedMarks ??= readMarks(this.deps.sessionId)
  }

  /** Stop returning messages; one still waiting is offered again by the next draft of the Session. */
  dispose(): void {
    this.disposed = true
    for (const stop of this.stops) stop()
    for (const { attachments } of this.waiting) this.deps.releaseAttachments(attachments ?? [])
  }

  /**
   * Report the attachments a page unload discarded, unless a refused message
   * can restore them; that is unknown until the projection arrives.
   */
  private settleUnload(refused: readonly UserMessage[] | undefined): void {
    if (!this.unloadUnsettled) return
    const restorable = [...this.marks.keys()].filter(id => this.marks.get(id) === true)
    if (refused === undefined && restorable.length > 0) return
    this.unloadUnsettled = false
    if (!restorable.some(id => refused?.some(message => message.id === id) === true)) this.deps.attachmentsUnavailable()
  }

  /** Take newly refused messages from the projection. */
  private receive(): void {
    const inbox = this.deps.inbox.getSnapshot()
    const refused = inbox === undefined ? undefined : inbox.refused ?? []
    this.settleUnload(refused)
    if (refused === undefined) return
    this.dropSettledMarks(refused)
    const found = !this.opened
    this.opened = true
    for (const message of refused) {
      if (this.seen.has(message.id)) continue
      this.seen.add(message.id)
      const marked = this.marks.get(message.id)
      if (marked === undefined) {
        const text = message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('')
        this.waiting.push({ message, text, found })
        continue
      }
      // The draft already has the message, so this only keeps other pages from returning it.
      void this.deps.claim(message, true)
      if (marked && this.deps.attachmentsUnloaded) this.waiting.push({ message, text: '', found, claimed: true })
    }
    void this.deliver()
  }

  /** Forget messages the Host no longer lists: the person sent another one. */
  private dropSettledMarks(refused: readonly UserMessage[]): void {
    const listed = new Set(refused.map(({ id }) => id))
    const settled = [...this.marks.keys()].filter(id => !listed.has(id))
    if (settled.length === 0) return
    for (const id of settled) this.marks.delete(id)
    writeMarks(this.deps.sessionId, this.marks)
  }

  /** Add waiting messages in order; a draft that refuses one is tried again when it changes. */
  private async deliver(): Promise<void> {
    if (this.returning || this.disposed || !this.deps.mayPrompt()) return
    this.returning = true
    try {
      for (let head = this.waiting[0]; head !== undefined; head = this.waiting[0]) {
        if (head.claimed === undefined) {
          const claimed = await this.deps.claim(head.message, head.found)
          if (this.isDisposed()) return
          if (!claimed) {
            this.waiting.shift()
            continue
          }
          head.claimed = true
        }
        if (head.attachments === undefined && hasAttachments(head.message)) await this.loadAttachments(head)
        if (this.isDisposed() || !this.deps.draft.returnMessage(head.text, head.attachments ?? [])) return
        this.waiting.shift()
        this.markReturned(head.message)
      }
    } finally {
      this.returning = false
    }
  }

  /** Read after an await, during which the Session may have closed. */
  private isDisposed(): boolean {
    return this.disposed
  }

  /** Restore one message's attachments; without them the text still returns. */
  private async loadAttachments(head: WaitingMessage): Promise<void> {
    try {
      const restored = await this.deps.restoreAttachments(head.message)
      head.attachments = this.disposed ? [] : restored
      if (this.disposed) this.deps.releaseAttachments(restored)
    } catch (error) {
      head.attachments = []
      if (this.disposed) return
      console.error('conversation attachments of a refused message could not be restored', error)
      this.deps.attachmentsUnavailable()
    }
  }

  /** Remember the message once its draft is saved, so a reload does not add it again. */
  private markReturned(message: UserMessage): void {
    this.deps.draft.whenDraftSaved(() => {
      const refused = this.deps.inbox.getSnapshot()?.refused ?? []
      if (!refused.some(({ id }) => id === message.id)) return
      this.marks.set(message.id, hasAttachments(message))
      writeMarks(this.deps.sessionId, this.marks)
    })
  }
}
