/**
 * `/clear` command: a manual, full-history reset of the current session's
 * surface. The durable log is never mutated — the current surface span after
 * the system prompt is shadowed via the same `surfaceOp: { op: 'replace' }` mechanism
 * compaction uses, under its own `context/clear` event so a manual reset
 * never enters compaction's own analytics. Nothing is lost: the shadowed
 * span's rendered text is captured into the replacement checkpoint's own
 * message source while it is still on the live surface, which is what
 * `readClearedHistory` in `clear.ts` reads back for `/clear --history`.
 *
 * @module @deepseek-ai/dsh-command-clear
 */

import type { Context } from '@deepseek-ai/cordis'
import { CommandDefinitionId } from '@deepseek-ai/dsh-commands'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
// Type-only: the `ctx.goals` Context merge for the optional open-goal notice.
import type {} from '@deepseek-ai/dsh-goal'
// Type-only: the `ctx.tokenMeter` Context merge for the shadow-price estimate.
import type {} from '@deepseek-ai/dsh-token-meter'
import { clearNow, readClearedHistory } from './clear.ts'
import { ManualClearError } from './errors.ts'
import type {} from './types.ts'

export type { ClearId } from './brand.ts'
export type { ClearCheckpointSource } from './checkpoint.ts'
export type { ClearResult } from './clear.ts'
export { ManualClearError } from './errors.ts'
export type { ManualClearErrorCode } from './errors.ts'

export const name = 'command-clear'
export const inject = ['commands', 'tokenMeter']

const USAGE = 'Usage: /clear (no arguments)'
const HISTORY_USAGE = 'Usage: /cleared (no arguments)'

/** Fail loudly if a locally closed union gains an unhandled member. */
/* v8 ignore start -- closed-union backstop is unreachable without violating the TypeScript contract */
function assertNever(value: never): never {
  throw /* plain-error: unreachable exhaustiveness guard for the closed failure code union. */ new TypeError(`unknown manual clear error code: ${String(value)}`)
}
/* v8 ignore stop */

/**
 * Execute one `/cleared` invocation: a read-only query, never a mutation —
 * named in the past tense so it does not read as another way to clear. A
 * separate, argument-free command rather than a `/clear --history` flag:
 * declaring an `input` descriptor on `/clear` itself would put its common,
 * argument-free invocation through the composer's two-step claim-then-submit
 * flow too — the same reason `/compact` declares no `input` despite also
 * being argument-free in its common case.
 */
function executeCleared(invocation: CommandInvocation): CommandResult {
  if (invocation.rawInput.trim().length > 0) return { kind: 'error', text: HISTORY_USAGE }
  const text = readClearedHistory(invocation.agent)
  return text === null
    ? { kind: 'success', text: 'Nothing has been cleared in this session yet.' }
    : { kind: 'success', text }
}

/** Execute one `/clear` invocation. */
async function executeClear(ctx: Context, invocation: CommandInvocation): Promise<CommandResult> {
  if (invocation.rawInput.trim().length > 0) return { kind: 'error', text: USAGE }

  const goal = ctx.get('goals')?.get(invocation.agent)
  const goalNotice = goal !== undefined && goal.phase !== 'complete'
    ? ' Note: an active Goal exists; clearing removes the context that explains it, not the Goal itself.'
    : ''

  try {
    const result = await clearNow(invocation.agent, ctx.tokenMeter, invocation.commandId)
    if (result === null) return { kind: 'success', text: 'Nothing to clear yet.' }
    return {
      kind: 'success',
      text: `Cleared ${result.shadowedSeqs.length} history items (~${result.shadowedTokenCount} tokens).${goalNotice}`,
      sourceEventSeq: result.replacementSeq,
    }
  } catch (error: unknown) {
    if (invocation.signal.aborted) return { kind: 'error', text: 'Clear cancelled.' }
    if (error instanceof ManualClearError) {
      switch (error.code) {
        case 'busy':
          return { kind: 'error', text: 'Clear is unavailable because this process has an active operation, or the agent is not idle.' }
        case 'cancelled':
          return { kind: 'error', text: 'Clear cancelled.' }
        case 'commit':
          return { kind: 'error', text: 'Clear did not finish cleanly; inspect the current session state before retrying.' }
        case 'persistence':
          return { kind: 'error', text: 'Clear finished, but the session could not be saved.' }
        /* v8 ignore next 2 -- ManualClearErrorCode is closed and every member is handled above */
        default: return assertNever(error.code)
      }
    }
    throw error
  }
}

/**
 * Register `/clear` and `/cleared` for every composed human-command adapter.
 * @param ctx - context carrying the command registry.
 */
export function apply(ctx: Context): void {
  const active = new Set<Promise<CommandResult>>()
  const track = (operation: Promise<CommandResult>): Promise<CommandResult> => {
    active.add(operation)
    const retire = (): void => { active.delete(operation) }
    void operation.then(retire, retire)
    return operation
  }

  ctx.effect(function* () {
    yield async () => { await Promise.allSettled(active) }
    yield ctx.commands.register({
      definitionId: CommandDefinitionId('@deepseek-ai/dsh-command-clear'),
      name: 'clear',
      description: 'Reset the conversation to empty context',
      handler: invocation => track(executeClear(ctx, invocation)),
    })
    yield ctx.commands.register({
      definitionId: CommandDefinitionId('@deepseek-ai/dsh-command-clear'),
      name: 'cleared',
      description: 'View what the last /clear removed (read-only, does not clear)',
      handler: invocation => track(Promise.resolve(executeCleared(invocation))),
    })
  }, 'command-clear lifecycle')
}
