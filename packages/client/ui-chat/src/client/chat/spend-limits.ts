/** Live spending figures behind the spending-limit notice, and the limit change it requests. */
import type { Context } from '@deepseek-ai/cordis'
import type { SpendSummaryReading } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ReachedSpendLimit } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** The Session's figures; `loading` before the first read, `unavailable` while this page cannot read them. */
export type SpendingState = SpendSummaryReading | 'loading' | 'unavailable'

/** Injected face of the spending-limit notice. */
export interface SpendLimitInjected {
  hooks: { spending: ObservableSnapshot<SpendingState> }
  /**
   * Change or remove one limit.
   * @param scope - the limit to change.
   * @param limitUsd - new limit in US dollars, or undefined to remove it.
   * @returns the figures after the change, or undefined when it could not be made.
   */
  changeSpendLimit: (scope: ReachedSpendLimit['scope'], limitUsd: number | undefined) => Promise<SpendSummaryReading | undefined>
}

/** One Session's figures, read while a notice shows them. */
interface SessionSpending extends SpendLimitInjected {
  /** Read again while a notice is mounted. */
  readonly refresh: () => void
}

/**
 * Bind the notice to the Host's spend ledger. A mounted notice reads the
 * figures once and again after any limit change or reconnect, so a limit
 * changed with `/budget`, in Settings, or in another window reaches it.
 * @param ctx - Chat plugin context.
 * @returns the injected face of one Session, stable for the plugin's lifetime.
 */
export function spendLimits(ctx: Context): (sessionId: SessionId) => SpendLimitInjected {
  const sessions = new Map<SessionId, SessionSpending>()
  let ledger: Context['remote']['spendBudget'] | undefined
  const refreshAll = (): void => { for (const session of sessions.values()) session.refresh() }

  ctx.inject(['remote.spendBudget'], (scope) => {
    scope.effect(function* () {
      ledger = scope.remote.spendBudget
      yield () => { ledger = undefined; refreshAll() }
      yield scope.remote.$on('spend-budget/session-limits-changed', refreshAll)
      yield scope.remote.$on('settings/document-updated', refreshAll)
      yield scope.on('connection/reset', refreshAll)
      refreshAll()
    }, 'ui-chat: spending figures')
  })

  const create = (sessionId: SessionId): SessionSpending => {
    const store = createSnapshotStore<SpendingState>('loading')
    let notices = 0
    let latest = 0
    /** Publish one answer unless a later request already started. */
    const settle = async (
      request: (remote: NonNullable<typeof ledger>) => ReturnType<NonNullable<typeof ledger>['summary']>,
    ): Promise<SpendSummaryReading | undefined> => {
      const order = ++latest
      const remote = ledger
      if (remote === undefined) {
        store.set('unavailable')
        return undefined
      }
      let next: SpendSummaryReading | undefined
      try {
        const result = await request(remote)
        if (result.ok) next = result.value
      } catch (error) {
        console.warn('[ui-chat] spending request failed:', error)
      }
      if (order !== latest) return next
      // A failed request keeps figures already read.
      if (next !== undefined) store.set(next)
      else if (store.getSnapshot() === 'loading') store.set('unavailable')
      return next
    }
    const refresh = (): void => {
      if (notices > 0) void settle(remote => remote.summary(sessionId))
    }
    return {
      hooks: {
        spending: {
          getSnapshot: () => store.getSnapshot(),
          subscribe: (listener) => {
            const unsubscribe = store.subscribe(listener)
            if (++notices === 1) refresh()
            return () => {
              notices--
              unsubscribe()
            }
          },
        },
      },
      changeSpendLimit: async (scope, limitUsd) => {
        const next = await settle(remote => remote.changeLimit(sessionId, { scope, ...limitUsd === undefined ? {} : { limitUsd } }))
        // The Host may have stored the change before the answer was lost.
        if (next === undefined) refresh()
        return next
      },
      refresh,
    }
  }

  return (sessionId) => {
    let session = sessions.get(sessionId)
    if (session === undefined) {
      session = create(sessionId)
      sessions.set(sessionId, session)
    }
    return session
  }
}
