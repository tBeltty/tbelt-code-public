/**
 * Spend budget: this session's and this month's spend against their limits.
 * @module @deepseek-ai/dsh-terminal-views/budget
 */
import type { ReachedSpendLimit } from '@deepseek-ai/dsh-llm/types'
import { endSentence, localMoment, nextUtcMonth } from '@deepseek-ai/dsh-util-values'
import { getCopyLocale, t } from './copy.ts'
import type { Style } from './ansi.ts'

/** Spend and limit of one scope. */
export interface SpendScope {
  readonly spentUsd: number
  readonly limitUsd?: number | undefined
  readonly unpricedCalls: number
}

/** What the Host reports about spend. */
export interface SpendSummary {
  readonly session: SpendScope
  readonly month: string
  readonly monthly: SpendScope
}

/** Plain spaces for the no-break ones Intl writes: the terminal wraps its own lines, and plain spaces copy and search better. */
function plainSpaces(text: string): string {
  return text.replace(/\s/gu, ' ')
}

/** A dollar amount to the cent, in the number format of the terminal's language. */
function usd(amount: number): string {
  const format = new Intl.NumberFormat(getCopyLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `$${plainSpaces(format.format(amount))}`
}

/** When the monthly limit starts over on this device's clock, or nothing once that time has passed. */
function monthReset(refusedAt: number): string[] {
  const at = nextUtcMonth(refusedAt)
  if (at <= Date.now()) return []
  const { date, time, atOne } = localMoment(getCopyLocale(), at)
  return [endSentence(t(atOne ? 'turn.monthResetsAtOne' : 'turn.monthResets', { date, time: plainSpaces(time) }))]
}

/**
 * Why a turn was refused, for each spending limit it reached.
 * @param limits - the limits recorded with the refusal.
 * @param refusedAt - epoch milliseconds of the refusal.
 * @returns that a limit was reached, then for each one its figures, the local time the month starts over
 * while it is ahead, and the command that changes it.
 */
export function spendLimitText(limits: readonly ReachedSpendLimit[], refusedAt: number): string {
  return [t('turn.spendLimit'), ...limits.flatMap(({ scope, spentUsd, limitUsd }) => {
    const figures = { spent: usd(spentUsd), limit: usd(limitUsd) }
    return scope === 'session'
      ? [t('turn.sessionSpendLimit', figures), t('turn.sessionSpendLimitCommand')]
      : [t('turn.monthSpendLimit', figures), ...monthReset(refusedAt), t('turn.monthSpendLimitCommand')]
  })].join(' ')
}

/** One scope as `$0.42 of $2.00`, or `$0.42` without a limit. */
function scopeText(scope: SpendScope): string {
  return scope.limitUsd === undefined
    ? usd(scope.spentUsd)
    : t('budget.of', { spent: usd(scope.spentUsd), limit: usd(scope.limitUsd) })
}

/**
 * The spend in words.
 * @param style - text styles.
 * @param summary - what the Host reports.
 * @returns lines to print: this session, this month, calls with no known price, and how to change a limit.
 */
export function budgetLines(style: Style, summary: SpendSummary): string[] {
  const unpriced = summary.session.unpricedCalls + summary.monthly.unpricedCalls
  return [
    t('budget.session', { spend: scopeText(summary.session) }),
    t('budget.month', { month: summary.month, spend: scopeText(summary.monthly) }),
    ...unpriced === 0 ? [] : [style.yellow(t('budget.unpriced', { session: summary.session.unpricedCalls, month: summary.monthly.unpricedCalls }))],
    style.dim(t('budget.hint')),
  ]
}
