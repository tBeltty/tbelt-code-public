import { useCallback, useId, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode, SyntheticEvent } from 'react'
import type { SpendScopeSummary, SpendSummaryReading } from '@deepseek-ai/dsh-api-remotes/client'
import { Button, formatNumber, Input, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ReachedSpendLimit } from '@deepseek-ai/dsh-llm/types'
import { nextUtcMonth } from '@deepseek-ai/dsh-util-values'
import type { ChatViewSlotProps } from '../contract/slots.ts'
import type { TurnErrorNode } from '../contract/snapshot.ts'
import { formatUsd, leastLimit, parseUsd, suggestedLimit } from './spend-amount.ts'
import type { SpendLimitInjected } from './spend-limits.ts'
import { monthResetText } from './spend-reset.ts'
import a11yCss from './accessibility.module.css'
import rowCss from './MessageItem.module.css'
import css from './SpendLimitNotice.module.css'

type Translate = ChatViewSlotProps['t']
type Scope = ReachedSpendLimit['scope']

/** Why the last attempt to change a limit did not lift it. */
type Problem = 'not-an-amount' | 'too-low' | 'failed'

/** Copy of each limit; the monthly one names its reach, because it applies to every Session. */
const COPY = {
  session: {
    reached: 'message.spendLimit.sessionReached',
    label: 'message.spendLimit.sessionLabel',
    raise: 'message.spendLimit.sessionRaise',
    remove: 'message.spendLimit.sessionRemove',
    tooLow: 'message.spendLimit.sessionTooLow',
    failed: 'message.spendLimit.sessionFailed',
    now: 'message.spendLimit.sessionNow',
    none: 'message.spendLimit.sessionNone',
    command: 'message.spendLimit.sessionCommand',
  },
  month: {
    reached: 'message.spendLimit.monthReached',
    label: 'message.spendLimit.monthLabel',
    raise: 'message.spendLimit.monthRaise',
    remove: 'message.spendLimit.monthRemove',
    tooLow: 'message.spendLimit.monthTooLow',
    failed: 'message.spendLimit.monthFailed',
    now: 'message.spendLimit.monthNow',
    none: 'message.spendLimit.monthNone',
    command: 'message.spendLimit.monthCommand',
  },
} as const

/** Both limits, in the order the notice names them. */
const SCOPES = ['session', 'month'] as const satisfies readonly Scope[]

/** A scope whose limit stops the next model step. */
type ReachedScope = SpendScopeSummary & { readonly limitUsd: number }

function scopeOf(reading: SpendSummaryReading, scope: Scope): SpendScopeSummary {
  return scope === 'session' ? reading.session : reading.monthly
}

function isReached(current: SpendScopeSummary): current is ReachedScope {
  return current.limitUsd !== undefined && current.spentUsd >= current.limitUsd
}

/** A limit the notice names, with the time its figures belong to. */
type NamedLimit = ReachedSpendLimit & { readonly at: number }

/** Each named limit with its figures, the month's reset while it is ahead of `now`, and the command on request. */
function refusal(limits: readonly NamedLimit[], now: number, command: boolean, t: Translate): string {
  const tag = t('format.locale')
  return limits.flatMap(({ scope, spentUsd, limitUsd, at }) => {
    const resetAt = nextUtcMonth(at)
    return [
      t(COPY[scope].reached, { spent: formatUsd(tag, spentUsd), limit: formatUsd(tag, limitUsd) }),
      ...scope === 'month' && resetAt > now ? [monthResetText(t, resetAt)] : [],
      ...command ? [t(COPY[scope].command)] : [],
    ]
  }).join(' ')
}

/** Field and actions that lift one reached limit. */
function SpendLimitForm({ scope, current, changeSpendLimit, onLifted, t }: {
  scope: Scope
  current: ReachedScope
  changeSpendLimit: SpendLimitInjected['changeSpendLimit']
  /** Runs after a change that lifts the limit. */
  onLifted: (scope: Scope) => void
  t: Translate
}) {
  const tag = t('format.locale')
  const copy = COPY[scope]
  const inputId = useId()
  const problemId = useId()
  const input = useRef<HTMLInputElement>(null)
  // Undefined until the person types, so the proposal follows the live figures.
  const [draft, setDraft] = useState<string | undefined>(undefined)
  const [problem, setProblem] = useState<Problem | undefined>(undefined)
  const [saving, setSaving] = useState(false)
  const proposal = formatNumber(tag, suggestedLimit(current.spentUsd, current.limitUsd), 2)
  const text = draft ?? proposal

  const change = useCallback(async (limitUsd: number | undefined): Promise<void> => {
    if (saving) return
    setSaving(true)
    setProblem(undefined)
    const next = await changeSpendLimit(scope, limitUsd)
    setSaving(false)
    if (next === undefined) setProblem('failed')
    else if (isReached(scopeOf(next, scope))) setProblem('too-low')
    else onLifted(scope)
  }, [changeSpendLimit, onLifted, saving, scope])
  const raise = (event: SyntheticEvent): void => {
    event.preventDefault()
    const amount = parseUsd(tag, text)
    if (amount !== undefined && amount > current.spentUsd) {
      void change(amount)
      return
    }
    setProblem(amount === undefined ? 'not-an-amount' : 'too-low')
    input.current?.focus()
  }
  const remove = useCallback(() => { void change(undefined) }, [change])
  const edit = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    setDraft(event.target.value)
    setProblem(undefined)
  }, [])
  const problemText = (kind: Problem): string => {
    if (kind === 'failed') return t(copy.failed)
    if (kind === 'not-an-amount') return t('message.spendLimit.invalid', { example: proposal })
    return t(copy.tooLow, { least: formatUsd(tag, leastLimit(current.spentUsd)), spent: formatUsd(tag, current.spentUsd) })
  }

  return (
    <form className={css.form} aria-busy={saving} noValidate onSubmit={raise} data-spend-limit-form={scope}>
      <label className={css.label} htmlFor={inputId}>
        {t(copy.label)}
        <span className={a11yCss.visuallyHidden}>{` ${t('message.spendLimit.currency')}`}</span>
      </label>
      <Input
        ref={input}
        id={inputId}
        className={css.amount as string}
        icon={<span aria-hidden>$</span>}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        readOnly={saving}
        aria-invalid={problem === 'not-an-amount' || problem === 'too-low'}
        aria-describedby={problem === undefined ? undefined : problemId}
        onChange={edit}
      />
      <div className={css.actions}>
        <Button type="submit" variant="primary" size="sm" className={css.action} aria-disabled={saving}>{t(copy.raise)}</Button>
        <Button size="sm" className={css.action} aria-disabled={saving} onClick={remove}>{t(copy.remove)}</Button>
      </div>
      {problem !== undefined && (
        <p id={problemId} className={css.problem} role="alert">
          {problemText(problem)}
        </p>
      )}
    </form>
  )
}

/**
 * The row of the refused turn, with the limit controls or outcome under it. A
 * reached limit is the person's own setting, so the row warns instead of
 * reporting an error, and shows no code.
 */
function NoticeRow({ node, limits, later = [], command = false, children, t }: {
  node: TurnErrorNode
  limits: readonly ReachedSpendLimit[]
  /** Limits that did not refuse this turn but stop the Session now. */
  later?: readonly ReachedSpendLimit[]
  /** Name the `/budget` command, for a page without controls to offer. */
  command?: boolean
  children?: ReactNode
  t: Translate
}) {
  const [openedAt] = useState(Date.now)
  const named = [...limits.map(limit => ({ ...limit, at: node.time })), ...later.map(limit => ({ ...limit, at: openedAt }))]
  return (
    <div className={rowCss.turnErrorRow}>
      <StateDot state="warning" className={rowCss.turnErrorDot} />
      <div className={rowCss.turnErrorCopy} role="status">
        <span className={rowCss.maxTokensTitle}>{t('message.spendLimit.title')}</span>
        <span className={rowCss.turnErrorMessage}>
          {refusal(named, openedAt, command, t)}
        </span>
      </div>
      {children}
    </div>
  )
}

interface NoticeProps extends InjectFace<SpendLimitInjected> {
  node: TurnErrorNode
  limits: readonly ReachedSpendLimit[]
  t: Translate
}

/**
 * The notice of the latest turn: it offers controls for each limit that stops
 * the Session now, including one reached after the turn, and invites the person
 * to send again only when no limit does.
 */
function CurrentSpendLimitNotice({ node, limits, useSpending, changeSpendLimit, t }: NoticeProps) {
  const spending = useSpending(state => state)
  const outcome = useRef<HTMLDivElement>(null)
  // A limit lifted here keeps its outcome even when it did not refuse this turn.
  const [liftedHere, setLiftedHere] = useState<readonly Scope[]>([])
  // The form that held the focus is gone. The outcome takes it rather than the
  // text box, where a repeated Enter would send the returned message.
  const onLifted = useCallback((scope: Scope) => {
    setLiftedHere(scopes => [...scopes, scope])
    const active = document.activeElement
    if (active === null || active === document.body || active.closest('[data-spend-limit-form]') !== null) outcome.current?.focus()
  }, [])
  if (spending === 'unavailable') return <NoticeRow node={node} limits={limits} command t={t} />
  const tag = t('format.locale')
  const refusedBy = (scope: Scope): boolean => limits.some(limit => limit.scope === scope)
  const scopes = spending === 'loading' ? [] : SCOPES
    .map(scope => ({ scope, current: scopeOf(spending, scope) }))
    .filter(({ scope, current }) => refusedBy(scope) || isReached(current) || liftedHere.includes(scope))
  const later = scopes.flatMap(({ scope, current }) => isReached(current) && !refusedBy(scope)
    ? [{ scope, spentUsd: current.spentUsd, limitUsd: current.limitUsd }]
    : [])
  const lifted = scopes.filter(({ current }) => !isReached(current)).map(({ scope, current }) => current.limitUsd === undefined
    ? t(COPY[scope].none)
    : t(COPY[scope].now, { limit: formatUsd(tag, current.limitUsd) }))
  if (scopes.length > 0 && lifted.length === scopes.length) lifted.push(t('message.spendLimit.sendAgain'))
  return (
    <NoticeRow node={node} limits={limits} later={later} t={t}>
      <div className={css.controls}>
        <div ref={outcome} className={css.outcome} role="status" tabIndex={-1}>{lifted.join(' ')}</div>
        {scopes.map(({ scope, current }) => isReached(current) && (
          <SpendLimitForm key={scope} scope={scope} current={current} changeSpendLimit={changeSpendLimit} onLifted={onLifted} t={t} />
        ))}
      </div>
    </NoticeRow>
  )
}

/**
 * A turn refused by spending limits. The latest turn's notice raises or removes
 * each limit that stops the Session now; it changes only the limit and never sends
 * the returned message. An earlier notice states the refusal alone, and a page
 * that cannot read the figures names the `/budget` command instead.
 * @param props - the failed turn, its reached limits, whether it is the latest turn, and the injected figures.
 * @returns the notice row.
 */
export function SpendLimitNotice({ latest, ...props }: NoticeProps & { latest: boolean }) {
  return latest
    ? <CurrentSpendLimitNotice {...props} />
    : <NoticeRow node={props.node} limits={props.limits} t={props.t} />
}
