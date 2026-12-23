/** The `/budget` input grammar and the one-line spend summary. */
import { formatUsd } from '@deepseek-ai/dsh-spend-budget/cost'
import type { SpendScopeSummary, SpendSummary } from '@deepseek-ai/dsh-spend-budget'

/** Usage text returned for input the command does not accept. */
export const BUDGET_USAGE = 'Usage: /budget, /budget <usd>, /budget off, /budget month <usd>, or /budget month off'

/** One parsed `/budget` request. */
export type BudgetRequest =
  | { readonly kind: 'summary' }
  | { readonly kind: 'set'; readonly scope: 'session' | 'month'; readonly limitUsd: number | undefined }

/** A dollar amount: digits with an optional fraction, optionally prefixed by `$`. */
const AMOUNT = /^\$?(\d+(?:\.\d+)?|\.\d+)$/

/**
 * Parse one limit argument.
 * @returns the amount, `undefined` for `off`, or `null` when the argument is neither.
 */
function parseLimit(argument: string): number | undefined | null {
  if (argument.toLowerCase() === 'off') return undefined
  const match = AMOUNT.exec(argument)
  if (match?.[1] === undefined) return null
  const limitUsd = Number(match[1])
  return Number.isFinite(limitUsd) ? limitUsd : null
}

/**
 * Parse the text after `/budget`.
 * @param rawInput - the invocation's raw input.
 * @returns the request, or `undefined` when the input matches no accepted form.
 */
export function parseBudgetInput(rawInput: string): BudgetRequest | undefined {
  const words = rawInput.trim().split(/\s+/).filter(word => word.length > 0)
  if (words.length === 0) return { kind: 'summary' }
  const monthly = words[0]?.toLowerCase() === 'month'
  const args = monthly ? words.slice(1) : words
  if (args.length !== 1 || args[0] === undefined) return undefined
  const limitUsd = parseLimit(args[0])
  if (limitUsd === null) return undefined
  return { kind: 'set', scope: monthly ? 'month' : 'session', limitUsd }
}

/** `$0.42 of $2.00`, or `$0.42` without a limit. */
function describeScope(scope: SpendScopeSummary): string {
  return scope.limitUsd === undefined
    ? formatUsd(scope.spentUsd)
    : `${formatUsd(scope.spentUsd)} of ${formatUsd(scope.limitUsd)}`
}

/**
 * The one-line `/budget` summary.
 * @param summary - the service's summary for the invoking Session.
 * @returns for example `This session: $0.42 of $2.00. This month: $3.10 of $20.00.`
 */
export function describeSummary(summary: SpendSummary): string {
  const line = `This session: ${describeScope(summary.session)}. This month: ${describeScope(summary.monthly)}.`
  const { unpricedCalls: sessionUnpriced } = summary.session
  const { unpricedCalls: monthUnpriced } = summary.monthly
  if (sessionUnpriced === 0 && monthUnpriced === 0) return line
  return `${line} Model calls with no known price, not counted: ${String(sessionUnpriced)} this session, ${String(monthUnpriced)} this month.`
}
