# Spend Budget

[dsh-spend-budget](../../packages/guard/spend-budget) (`ctx.spendBudget`, `SpendBudget`) keeps a local ledger of model spend and refuses the next model step once a limit is reached. Spend is each request's provider-reported `TokenUsage` priced at the route's `LlmModelPricing` list price from `ctx.llm.resolveModelInfo()`. The ledger lives in the `spend_budget` storage domain: one record per UTC calendar month and one per budget session, the top session of a subagent lineage. The package README owns the pricing table, the refusal text, and the service contract; [dsh-command-budget](../../packages/guard/command-budget) is the `/budget` consumer.

Source: [`packages/guard/spend-budget/src/index.ts`](../../packages/guard/spend-budget/src/index.ts)

## Data

`SpendSummary` reports one session and the current month as `SpendScopeSummary` values: `spentUsd`, the optional `limitUsd`, and `unpricedCalls`, the requests whose route publishes no price. `SpendLimitBreach` names one reached limit by `scope` (`session` or `month`). `SpendLimitChange` names the limit a client changes by the same `scope`, with its new `limitUsd`; an absent value removes the limit.

## Placement

The ledger is one per host. In the Web and Desktop composition the service and `/budget` stay on the host plane, so the `agent/pre-step` guard and the command reach every session regardless of its agent preset.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxspendbudget--spendbudget"></a>

### `ctx.spendBudget` — `SpendBudget`

Owns the `spend_budget` storage domain, records spend from committed model requests, and refuses model steps past a reached limit.

```ts cordis-catalog
/**
 * Spend and limits for one Session and the current UTC month. Reflects
 * settled accounting; call {@link whenSettled} first to include requests
 * whose pricing is still in flight.
 * @param session - any Session; a subagent Session reports its top Session's record.
 * @returns the budget Session's figures and the current month's figures.
 */
summary(session: SessionId): SpendSummary

/**
 * Spend and limits after every accounting job started so far has settled,
 * for clients that read once a turn ends.
 * @param session - any Session; a subagent Session reports its top Session's record.
 * @returns the budget Session's figures and the current month's figures.
 */
@Remote('summary') async settledSummary(session: SessionId): Promise<SpendSummaryReading>

/**
 * The current UTC month's spend and limit after every accounting job started
 * so far has settled, for clients with no Session in view.
 * @returns the month and its figures.
 */
@Remote('month') async settledMonth(): Promise<SpendMonthReading>

/**
 * Change one limit for a client and read the result back.
 * @param session - the Session in view; a `session` change applies to its budget Session.
 * @param change - the limit to change and its new value.
 * @returns the figures after the change is stored and pending accounting has settled.
 * @throws RangeError when the new limit is not a finite number at or above 0.
 * @throws HarnessError `SPEND_LIMIT_NOT_EDITABLE` when the monthly limit cannot be changed here.
 */
@Remote('changeLimit') async changeLimit(session: SessionId, change: SpendLimitChange): Promise<SpendSummaryReading>

/**
 * Set or clear the spend limit of a Session's budget Session, then emit
 * `spend-budget/session-limits-changed`.
 * @param session - any Session; a subagent Session sets its top Session's limit.
 * @param limitUsd - limit in US dollars, or `undefined` to remove the limit.
 * @returns after the limit is durably stored.
 * @throws RangeError when `limitUsd` is not a finite number at or above 0.
 */
async setSessionLimit(session: SessionId, limitUsd: number | undefined): Promise<void>

/**
 * Set or clear the monthly limit through Settings, persisting it in this
 * plugin's profile entry and updating the live `monthlyLimitUsd` value.
 * @param limitUsd - limit in US dollars, or `undefined` to remove the limit.
 * @returns after the profile write and its live update.
 * @throws RangeError when `limitUsd` is not a finite number at or above 0.
 * @throws HarnessError `SPEND_LIMIT_NOT_EDITABLE` when no Settings service is mounted or the plugin has no profile entry;
 * a write Settings refuses throws its own error.
 */
async setMonthlyLimit(limitUsd: number | undefined): Promise<void>

/**
 * Wait until every accounting job started so far has settled, including
 * jobs started while waiting.
 * @returns once no accounting job is pending.
 */
async whenSettled(): Promise<void>
```

Types: [SessionId](core.md)

Source: [`packages/guard/spend-budget/src/index.ts`](../../packages/guard/spend-budget/src/index.ts)

<a id="spend-budget-events"></a>

### `spend-budget/*` events

<a id="spend-budgetsession-limits-changed--emit"></a>

#### `spend-budget/session-limits-changed` — emit

A Session spend limit was stored or removed. Payload-free; consumers re-read `ctx.spendBudget.summary()` (Remote `spendBudget/summary`). Fires after the durable write. A monthly limit change is announced by `settings/document-updated` instead, because Settings owns that value. Observer failures are contained and cannot veto the change.

```ts cordis-catalog
/**
 * A Session spend limit was stored or removed. Payload-free; consumers
 * re-read `ctx.spendBudget.summary()` (Remote `spendBudget/summary`). Fires
 * after the durable write. A monthly limit change is announced by
 * `settings/document-updated` instead, because Settings owns that value.
 * Observer failures are contained and cannot veto the change.
 * @mode emit
 */
'spend-budget/session-limits-changed'(): void
```

Source: [`packages/guard/spend-budget/src/types.ts`](../../packages/guard/spend-budget/src/types.ts)
<!-- END GENERATED cordis-surface -->
