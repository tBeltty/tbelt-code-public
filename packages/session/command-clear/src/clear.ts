/** The clear transaction and the reader of the last cleared span. */

import { randomUUID } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { CommandId } from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { Message } from '@deepseek-ai/dsh-llm'
import type { SessionSeq } from '@deepseek-ai/dsh-session'
import type { TokenMeter } from '@deepseek-ai/dsh-token-meter'
import { ClearId } from './brand.ts'
import { clearCheckpointSource, isClearCheckpointSource } from './checkpoint.ts'
import { ManualClearError } from './errors.ts'
import type {} from './types.ts'

/** Landed result of one manual clear transaction. */
export interface ClearResult {
  readonly clearId: ClearId
  readonly shadowedSeqs: readonly SessionSeq[]
  readonly shadowedTokenCount: number
  readonly replacementSeq: SessionSeq
}

/**
 * Reset the agent's session to its system prompt, shadowing the rest of the
 * current history under one `context/clear` transaction. Requires an idle agent,
 * the same guarantee `/compact` and `/undo` rely on for a session mutation.
 * @param agent - agent whose session is reset.
 * @param tokenMeter - meter that estimates the shadowed tokens. Passed in
 * because `agent.ctx` does not inject `tokenMeter`.
 * @param sourceCommandId - initiating `/clear` command, when manual.
 * @returns the landed transaction, or `null` when there was nothing to clear.
 * @throws {@link ManualClearError} `busy` when other work owns the agent,
 * `commit` when the session rejects the transaction, or `persistence` when
 * the committed clear cannot be saved.
 */
export async function clearNow(
  agent: Agent,
  tokenMeter: TokenMeter,
  sourceCommandId?: CommandId,
): Promise<ClearResult | null> {
  let pending: Promise<ClearResult | null>
  try {
    pending = agent.runMaintenance(async () => {
      const { session } = agent
      // The system prompt at node 0 stays; the session only accepts a
      // `system/message` replacement over that node.
      const keepsHead = session.surface.headIsSystemPrompt
      const shadowedSeqs = session.surface.nodes.slice(keepsHead ? 1 : 0)
      const start = shadowedSeqs[0]
      const end = shadowedSeqs[shadowedSeqs.length - 1]
      if (start === undefined || end === undefined) return null

      // The shadowed span runs to the end of the surface, so `deriveMessages()`
      // (the live projection) minus the system prompt is exactly the content
      // this clear removes — read it here, while it is still live, instead of
      // reading the durable log back by seq after the fact. An empty system
      // prompt derives no message.
      const liveMessages = session.deriveMessages()
      const shadowedMessages = keepsHead && liveMessages[0]?.role === 'system' ? liveMessages.slice(1) : liveMessages
      let shadowedTokenCount = 0
      for (const message of shadowedMessages) shadowedTokenCount += tokenMeter.estimateMessage(message)
      const shadowedText = renderMessages(shadowedMessages)

      const clearId = ClearId(randomUUID())
      let replacement
      try {
        session.append('context/clear', {
          clearId,
          ...sourceCommandId === undefined ? {} : { sourceCommandId },
          shadowedRange: { start, end },
          shadowedSeqs,
          shadowedTokenCount,
        })
        replacement = session.append('user/message', createUserMessage({
          content: [{ type: 'text', text: 'Context cleared.' }],
          source: clearCheckpointSource(clearId, shadowedText, sourceCommandId),
        }), {
          surfaceOp: { op: 'replace', startSeq: start, endSeq: end },
          sourceEventSeqs: [...shadowedSeqs],
        })
      } catch (error: unknown) {
        throw new ManualClearError('commit', 'clear could not be committed', { cause: error })
      }
      try {
        await agent.ctx.sessions.flush(session)
      } catch (error: unknown) {
        throw new ManualClearError('persistence', 'clear finished, but the session could not be saved', { cause: error })
      }
      return { clearId, shadowedSeqs, shadowedTokenCount, replacementSeq: replacement.seq }
    })
  } catch (error: unknown) {
    // `runMaintenance` throws synchronously only when other work owns the agent.
    throw new ManualClearError('busy', 'clear requires an idle agent with no waking queued work', { cause: error })
  }
  return await pending
}

/** Render messages as `role: text` blocks, one per line pair, skipping empty content. */
function renderMessages(messages: readonly Message[]): string {
  const lines: string[] = []
  for (const message of messages) {
    const text = message.content
      .map(block => block.type === 'text' ? block.text : `[${block.type}]`)
      .join('')
      .trim()
    if (text !== '') lines.push(`${message.role}: ${text}`)
  }
  return lines.join('\n\n')
}

/**
 * Reconstruct the most recently cleared span as readable text, for
 * `/clear --history`. The replacement checkpoint carries the shadowed span's
 * rendered text in its own message source (captured while that content was
 * still live), so this reads the current surface rather than the durable log
 * by seq.
 * @param agent - agent whose current surface is read.
 * @returns rendered text of the last cleared span, or `null` when this
 * session has never been cleared.
 */
export function readClearedHistory(agent: Agent): string | null {
  const { session } = agent
  const messages = session.deriveMessages()
  for (let i = messages.length - 1; i >= 0; i--) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- bounded by the loop condition
    const message = messages[i]!
    if (!isClearCheckpointSource(message.source)) continue
    return message.source.shadowedText === '' ? null : message.source.shadowedText
  }
  return null
}
