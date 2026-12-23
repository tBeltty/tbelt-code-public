/**
 * Which page has each refused message. A page that returns one to its text box
 * holds the message for as long as its claim stream stays open, so two pages
 * never return the same message. Claims live in memory only: they describe
 * connected pages.
 * @module @deepseek-ai/dsh-api-session-controller/src/refused-claims
 */
import type { SessionClaimRefusedFrame, SessionClaimRefusedRequest } from './types.ts'

/** Resolve once the signal aborts. */
function aborted(signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
}

/** Grants each refused message to one connected page at a time. */
export class RefusedMessageClaims {
  private readonly claimed = new Set<string>()

  /**
   * Claim one refused message.
   * @param request - Session and message identity.
   * @param signal - closes with the page's connection or its own release.
   * @returns one answer; a granted claim lasts until `signal` aborts, a denied stream ends.
   */
  async *claim(request: SessionClaimRefusedRequest, signal: AbortSignal): AsyncGenerator<SessionClaimRefusedFrame> {
    const key = `${request.sessionId}/${request.messageId}`
    if (this.claimed.has(key)) {
      yield { granted: false }
      return
    }
    this.claimed.add(key)
    try {
      yield { granted: true }
      await aborted(signal)
    } finally {
      this.claimed.delete(key)
    }
  }
}
