/**
 * Public types of the spend budget service.
 * @module @deepseek-ai/dsh-spend-budget/src/types
 */

import type { ReachedSpendLimit } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

declare module '@deepseek-ai/cordis' {
  interface Events {
    /**
     * A Session spend limit was stored or removed. Payload-free; consumers
     * re-read `ctx.spendBudget.summary()` (Remote `spendBudget/summary`). Fires
     * after the durable write. A monthly limit change is announced by
     * `settings/document-updated` instead, because Settings owns that value.
     * Observer failures are contained and cannot veto the change.
     * @mode emit
     */
    'spend-budget/session-limits-changed'(): void
  }
}

/** A UTC calendar month as `YYYY-MM`, the key of one month record. */
export type SpendMonth = `${number}-${number}`

/** Spend, limit, and unpriced-call count of one accounting scope. */
export interface SpendScopeSummary {
  /** Priced spend in US dollars. */
  readonly spentUsd: number
  /** Spend at or above which model steps are refused; absent means no limit. */
  readonly limitUsd?: number
  /** Model calls that reported usage for a route with no known price; their cost is not in `spentUsd`. */
  readonly unpricedCalls: number
}

/** Spend summary for one Session and the current UTC month. */
export interface SpendSummary {
  /** The Session whose record holds the spend: the queried Session, or the top Session of its subagent lineage. */
  readonly budgetSession: SessionId
  /** The budget Session's spend and limit. */
  readonly session: SpendScopeSummary
  /** The UTC month the `month` figures belong to. */
  readonly month: SpendMonth
  /** The month's spend across every Session, and the configured monthly limit. */
  readonly monthly: SpendScopeSummary
}

/**
 * {@link SpendSummary} as the `spendBudget` Remote returns it. The month is
 * plain `YYYY-MM` text because the wire codec cannot carry a template-literal type.
 */
export interface SpendSummaryReading extends Omit<SpendSummary, 'month'> {
  /** The UTC month the `monthly` figures belong to, as `YYYY-MM`. */
  readonly month: string
}

/** The current month's figures as the `spendBudget` Remote's `month` read returns them. */
export type SpendMonthReading = Pick<SpendSummaryReading, 'month' | 'monthly'>

/** A limit change requested over the `spendBudget` Remote. */
export interface SpendLimitChange {
  /** `session` changes the budget Session's limit, `month` the monthly limit. */
  readonly scope: 'session' | 'month'
  /** New limit in US dollars, at or above 0; absent removes the limit. */
  readonly limitUsd?: number
}

/** One limit that refuses the next model step. */
export type SpendLimitBreach = ReachedSpendLimit
