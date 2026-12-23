/**
 * Human-facing `/budget` command over `@deepseek-ai/dsh-spend-budget`: shows
 * this Session's and this month's spend, and sets or clears either limit.
 * @module @deepseek-ai/dsh-command-budget
 */

import type { Context } from '@deepseek-ai/cordis'
import { CommandDefinitionId } from '@deepseek-ai/dsh-commands'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import { formatUsd } from '@deepseek-ai/dsh-spend-budget/cost'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import { BUDGET_USAGE, describeSummary, parseBudgetInput } from './input.ts'

export type { BudgetRequest } from './input.ts'

export const name = 'command-budget'
export const inject = ['commands', 'spendBudget']

/** Confirmation text for one applied limit change. */
function describeChange(scope: 'session' | 'month', limitUsd: number | undefined): string {
  switch (scope) {
    case 'session':
      return limitUsd === undefined
        ? 'This session has no spend limit now.'
        : `This session's spend limit is now ${formatUsd(limitUsd)}.`
    case 'month':
      return limitUsd === undefined
        ? 'There is no monthly spend limit now.'
        : `The monthly spend limit is now ${formatUsd(limitUsd)}.`
    default:
      return assertNever(scope, 'budget scope')
  }
}

/** Execute one `/budget` request. */
async function executeBudget(ctx: Context, invocation: CommandInvocation): Promise<CommandResult> {
  const request = parseBudgetInput(invocation.rawInput)
  if (request === undefined) return { kind: 'error', text: BUDGET_USAGE }
  const sessionId = invocation.agent.session.id
  switch (request.kind) {
    case 'summary':
      await ctx.spendBudget.whenSettled()
      return { kind: 'success', text: describeSummary(ctx.spendBudget.summary(sessionId)) }
    case 'set':
      if (request.scope === 'session') {
        await ctx.spendBudget.setSessionLimit(sessionId, request.limitUsd)
      } else {
        try {
          await ctx.spendBudget.setMonthlyLimit(request.limitUsd)
        } catch (error: unknown) {
          return { kind: 'error', text: `Could not change the monthly spend limit: ${error instanceof Error ? error.message : String(error)}` }
        }
      }
      return { kind: 'success', text: describeChange(request.scope, request.limitUsd) }
    default:
      return assertNever(request, 'budget request')
  }
}

/**
 * Register `/budget` for every composed human-command adapter.
 * @param ctx - context carrying the command registry and `ctx.spendBudget`.
 */
export function apply(ctx: Context): void {
  const active = new Set<Promise<CommandResult>>()
  const handler = (invocation: CommandInvocation): Promise<CommandResult> => {
    const operation = executeBudget(ctx, invocation)
    active.add(operation)
    const retire = (): void => { active.delete(operation) }
    // Both branches retire without rethrowing, so the derived observer promise
    // cannot become an unhandled mirror of an expected handler rejection.
    void operation.then(retire, retire)
    return operation
  }

  ctx.effect(function* () {
    // Drain before registration: composite teardown is LIFO, so no new
    // invocation enters while started handlers settle.
    yield async () => { await Promise.allSettled(active) }
    yield ctx.commands.register({
      definitionId: CommandDefinitionId('@deepseek-ai/dsh-command-budget'),
      name: 'budget',
      description: 'Show model spend for this session and month, or set a spend limit',
      input: { hint: '<usd> | off | month <usd> | month off' },
      handler,
    })
  }, 'command-budget lifecycle')
}
