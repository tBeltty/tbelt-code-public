/** This page's claims on one Session's refused messages. */
import { RemoteStreamCarrierError, type RemoteStream, type RemoteStreamOptions } from '@deepseek-ai/dsh-api-gateway/client'
import type { MessageId, UserMessage } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionClaimRefusedFrame, SessionClaimRefusedRequest } from '../../types.ts'
import type { SentPrompts } from './sent-prompts.ts'

/** The Remote calls a claim makes. */
interface ClaimRemote {
  $stream<Item>(options: RemoteStreamOptions<Item>): RemoteStream<Item>
  readonly session: {
    claimRefused(request: SessionClaimRefusedRequest, signal: AbortSignal): AsyncIterable<SessionClaimRefusedFrame>
  }
}

interface Claim {
  readonly stream: RemoteStream<SessionClaimRefusedFrame>
  readonly granted: Promise<boolean>
}

/** Claims refused messages from the Host and holds them until they leave the refused list. */
export class ClientRefusedClaims {
  private readonly claims = new Map<MessageId, Claim>()

  /**
   * @param sessionId - Session that lists the messages.
   * @param remote - Remote calls that open and hold a claim.
   * @param sent - prompts this page sent.
   */
  constructor(
    private readonly sessionId: SessionId,
    private readonly remote: ClaimRemote,
    private readonly sent: SentPrompts,
  ) {}

  /**
   * Ask for one refused message. A message refused while this page was open
   * belongs to the page that sent it; one found when the Session opens
   * belongs to the first page that asks while no other has it.
   * @param message - refused message.
   * @param found - whether the message was already refused when the Session opened here.
   * @returns whether this page returns the message to its text box.
   */
  claim(message: UserMessage, found: boolean): Promise<boolean> {
    const existing = this.claims.get(message.id)
    if (existing !== undefined) return existing.granted
    const { source } = message
    if (!found && source.kind === 'user' && 'rpcId' in source && !this.sent.has(source.rpcId)) return Promise.resolve(false)
    const stream = this.remote.$stream<SessionClaimRefusedFrame>({
      name: 'refused message claim',
      open: signal => this.remote.session.claimRefused({ sessionId: this.sessionId, messageId: message.id }, signal),
      ended: () => new RemoteStreamCarrierError('refused message claim ended while it was held'),
    })
    const claim: Claim = { stream, granted: this.hold(message.id, stream) }
    this.claims.set(message.id, claim)
    return claim.granted
  }

  /**
   * End the claim on every message the Host no longer lists.
   * @param refused - messages the Host still lists.
   */
  retain(refused: readonly UserMessage[]): void {
    const listed = new Set(refused.map(({ id }) => id))
    for (const [id, { stream }] of this.claims) {
      if (listed.has(id)) continue
      this.claims.delete(id)
      void stream.dispose()
    }
  }

  /**
   * End every claim this page holds.
   * @returns once every claim stream has closed.
   */
  async dispose(): Promise<void> {
    const streams = [...this.claims.values()].map(({ stream }) => stream)
    this.claims.clear()
    await Promise.all(streams.map(stream => stream.dispose()))
  }

  /** Answer with the first frame and keep the claim open across reconnections. */
  private hold(id: MessageId, stream: RemoteStream<SessionClaimRefusedFrame>): Promise<boolean> {
    const answer = Promise.withResolvers<boolean>()
    const follow = async (): Promise<void> => {
      for await (const item of stream) {
        item.accept()
        answer.resolve(item.value.granted)
        // Another page has it; asking again later, when the Session is reopened, starts a new claim.
        if (!item.value.granted) break
      }
    }
    void follow().catch((error: unknown) => {
      console.error('the claim on a refused message failed; an unreturned message comes back when the Session is opened again', error)
    }).finally(() => {
      answer.resolve(false)
      if (this.claims.get(id)?.stream === stream) this.claims.delete(id)
    })
    return answer.promise
  }
}
