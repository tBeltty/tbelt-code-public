// @vitest-environment jsdom
/** The notice of a turn refused by spending limits: its copy, and the controls that lift a limit without sending anything. */
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { SpendSummaryReading } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { el as commonEl } from '@deepseek-ai/dsh-client-locale/src/locales/el.ts'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { es as commonEs } from '@deepseek-ai/dsh-client-locale/src/locales/es.ts'
import { fr as commonFr } from '@deepseek-ai/dsh-client-locale/src/locales/fr.ts'
import type { TurnErrorNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ReachedSpendLimit } from '@deepseek-ai/dsh-llm/types'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { TurnErrorItem } from '../src/client/chat/MessageItem.tsx'
import { SpendLimitNotice } from '../src/client/chat/SpendLimitNotice.tsx'
import { TurnProcessNodeView } from '../src/client/chat/TurnProcessNodeView.tsx'
import type { ChatNodeViewProps } from '../src/client/contract/slots.ts'
import type { SpendingState, SpendLimitInjected } from '../src/client/chat/spend-limits.ts'
import { monthResetText } from '../src/client/chat/spend-reset.ts'
import { el, en, es, fr } from '../src/client/locale.ts'

const DAY = 86_400_000

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 22) }) })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const session = { scope: 'session', spentUsd: 5.024, limitUsd: 5 } as const
const month = { scope: 'month', spentUsd: 1234.5, limitUsd: 1200 } as const
const spanish = makeTranslate(es, commonEs)
const refusal = (fields: Partial<TurnErrorNode>): TurnErrorNode => ({
  kind: 'turn-error', seq: 2, time: Date.UTC(2026, 11, 22), turn: 1, step: 0,
  message: 'This session reached its spend limit: $5.02 spent of $5.00.', code: 'SPEND_LIMIT', ...fields,
})

/** Figures with both limits as given; `undefined` means no limit. */
function reading(sessionLimit: number | undefined, monthLimit?: number): SpendSummaryReading {
  return {
    budgetSession: SessionId('s'),
    session: { spentUsd: 5.024, unpricedCalls: 0, ...sessionLimit === undefined ? {} : { limitUsd: sessionLimit } },
    month: '2026-12',
    monthly: { spentUsd: 1234.5, unpricedCalls: 0, ...monthLimit === undefined ? {} : { limitUsd: monthLimit } },
  }
}

/** Render the notice over live figures and a scripted change. */
function renderNotice(options: {
  spending: SpendingState
  limits?: readonly ReachedSpendLimit[]
  latest?: boolean
  t?: typeof spanish
  change?: SpendLimitInjected['changeSpendLimit']
}) {
  const store = createSnapshotStore<SpendingState>(options.spending)
  const changeSpendLimit = vi.fn(options.change ?? (async (scope, limitUsd) => {
    const current = store.getSnapshot()
    if (typeof current === 'string') throw new Error('the figures must be readable to change a limit')
    const next = scope === 'session' ? reading(limitUsd, current.monthly.limitUsd) : reading(current.session.limitUsd, limitUsd)
    store.set(next)
    return next
  }))
  const limits = options.limits ?? [session]
  render(
    <SpendLimitNotice
      node={refusal({ spendLimits: limits })} limits={limits} latest={options.latest ?? true}
      useSpending={selector => useSyncExternalStore(listener => store.subscribe(listener), () => selector(store.getSnapshot()))}
      changeSpendLimit={changeSpendLimit} t={options.t ?? spanish}
    />,
  )
  return { store, changeSpendLimit }
}

const field = (): HTMLInputElement => screen.getByRole('textbox')
const type = (value: string): void => { fireEvent.change(field(), { target: { value } }) }
const statuses = (): (string | null)[] => screen.getAllByRole('status').map(item => item.textContent)

describe('refusal copy', () => {
  it.each([
    ['en', makeTranslate(en, commonEn),
      ['This session: $5.02 of $5.00. Raise the limit with /budget <usd> or remove it with /budget off. This month: $1,234.50 of $1,200.00.',
        'Raise the limit with /budget month <usd>, remove it with /budget month off, or change it in Settings, under Spending.']],
    ['es', spanish,
      ['Esta sesión: $5,02 de $5,00. Sube el límite con /budget <monto> o quítalo con /budget off. Este mes: $1234,50 de $1200,00.',
        'Sube el límite con /budget month <monto>, quítalo con /budget month off o cámbialo en Ajustes, en Gasto.']],
    ['fr', makeTranslate(fr, commonFr),
      ['Cette session\u00a0: $5,02 sur $5,00. Augmentez la limite avec /budget <montant> ou supprimez-la avec /budget off. Ce mois-ci\u00a0: $1\u202f234,50 sur $1\u202f200,00.',
        'Augmentez la limite avec /budget month <montant>, supprimez-la avec /budget month off ou modifiez-la dans Paramètres, sous Dépenses.']],
    ['el', makeTranslate(el, commonEl),
      ['Αυτή η συνεδρία: $5,02 από $5,00. Αυξήστε το όριο με /budget <ποσό> ή καταργήστε το με /budget off. Αυτός ο μήνας: $1.234,50 από $1.200,00.',
        'Αυξήστε το όριο με /budget month <ποσό>, καταργήστε το με /budget month off ή αλλάξτε το στις Ρυθμίσεις, στην ενότητα Δαπάνες.']],
  ] as const)('names the command when the page cannot read the figures (%s)', (_locale, t, [figures, monthCommand]) => {
    renderNotice({ spending: 'unavailable', limits: [session, month], t })
    expect(statuses()).toEqual([`${t('message.spendLimit.title')}${figures} ${monthResetText(t, Date.UTC(2027, 0, 1))} ${monthCommand}`])
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('reads as a reached limit, without a code or the error color', () => {
    renderNotice({ spending: reading(5) })
    expect(screen.getByText('Límite de gasto alcanzado')).toBeTruthy()
    expect(screen.queryByText('Este turno falló')).toBeNull()
    expect(screen.queryByText('SPEND_LIMIT')).toBeNull()
    expect(document.querySelector('[data-state="warning"]')).not.toBeNull()
    expect(document.querySelector('[data-state="error"]')).toBeNull()
  })

  it('names the monthly reset until it passes, and only for a monthly limit', () => {
    const resets = monthResetText(spanish, Date.UTC(2027, 0, 1))
    renderNotice({ spending: reading(5, 1200), limits: [month], latest: false })
    expect(statuses()[0]).toBe(`Límite de gasto alcanzadoEste mes: $1234,50 de $1200,00. ${resets}`)
    cleanup()
    renderNotice({ spending: reading(5), limits: [session] })
    expect(statuses()[0]).not.toContain(resets)
    cleanup()
    vi.setSystemTime(Date.UTC(2026, 11, 22) + 10 * DAY)
    renderNotice({ spending: reading(5, 1200), limits: [month], latest: false })
    expect(statuses()[0]).toBe('Límite de gasto alcanzadoEste mes: $1234,50 de $1200,00.')
  })

  it('shows the recorded message of a refusal written before the limits were recorded', () => {
    render(<TurnErrorItem node={refusal({})} t={spanish} />)
    expect(screen.getByText('This session reached its spend limit: $5.02 spent of $5.00.')).toBeTruthy()
  })
})

describe('limit controls', () => {
  it.each([
    ['en', makeTranslate(en, commonEn), '10.00', 'New limit for this session in US dollars', 'Raise limit', 'Remove limit',
      'Current limit for this session: $10.00. Send your message when you are ready.'],
    ['es', spanish, '10,00', 'Nuevo límite de esta sesión en dólares estadounidenses', 'Subir límite', 'Quitar límite',
      'Límite actual de esta sesión: $10,00. Envía tu mensaje cuando quieras.'],
    ['fr', makeTranslate(fr, commonFr), '10,00', 'Nouvelle limite de cette session en dollars américains', 'Augmenter la limite', 'Supprimer la limite',
      'Limite actuelle de cette session\u00a0: $10,00. Envoyez votre message quand vous voulez.'],
    ['el', makeTranslate(el, commonEl), '10,00', 'Νέο όριο για αυτή τη συνεδρία σε δολάρια ΗΠΑ', 'Αύξηση ορίου', 'Κατάργηση ορίου',
      'Τρέχον όριο αυτής της συνεδρίας: $10,00. Στείλτε το μήνυμά σας όταν θέλετε.'],
  ] as const)('proposes a limit above the spend in the format of the language and raises to it (%s)', async (_locale, t, proposal, label, raise, remove, outcome) => {
    const { changeSpendLimit } = renderNotice({ spending: reading(5), t })
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe(proposal)
    expect(screen.getByRole('button', { name: remove })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: raise }))
    // Compare the exact text: the default normalizer turns the French no-break space into a plain one.
    await screen.findByText(outcome, { normalizer: text => text })
    expect(changeSpendLimit).toHaveBeenCalledExactlyOnceWith('session', 10)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('refuses an amount at or below the spend, says the least amount, and keeps the focus in the field', () => {
    const { changeSpendLimit } = renderNotice({ spending: reading(5) })
    for (const amount of ['5,02', '5,024', '3']) {
      type(amount)
      expect(screen.queryByRole('alert')).toBeNull()
      fireEvent.submit(field())
      const alert = screen.getByRole('alert')
      expect(alert.textContent).toBe('Escribe $5,03 o más. Esta sesión ya gastó $5,02.')
      expect(field().getAttribute('aria-describedby')).toBe(alert.id)
      expect(field().getAttribute('aria-invalid')).toBe('true')
      expect(document.activeElement).toBe(field())
    }
    type('diez')
    fireEvent.submit(field())
    expect(screen.getByRole('alert').textContent).toBe('Escribe un monto en dólares, por ejemplo 10,00.')
    expect(changeSpendLimit).not.toHaveBeenCalled()
  })

  it('changes the monthly limit, and says so, when that is the one reached', async () => {
    const { changeSpendLimit } = renderNotice({ spending: reading(undefined, 1200), limits: [month] })
    expect(screen.getByLabelText<HTMLInputElement>(/^Nuevo límite mensual, para todas las sesiones/).value).toBe('2400,00')
    type('1.234,50')
    fireEvent.click(screen.getByRole('button', { name: 'Subir límite mensual' }))
    expect(screen.getByRole('alert').textContent).toBe('Escribe $1234,51 o más. Este mes ya se gastaron $1234,50.')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar límite mensual' }))
    await screen.findByText('Ya no hay límite de gasto mensual. Envía tu mensaje cuando quieras.')
    expect(changeSpendLimit).toHaveBeenCalledExactlyOnceWith('month', undefined)
  })

  it('keeps the controls of the limit that still stops the Session', async () => {
    renderNotice({ spending: reading(5, 1200), limits: [session, month] })
    fireEvent.click(screen.getByRole('button', { name: 'Subir límite' }))
    await screen.findByText('Límite actual de esta sesión: $10,00.')
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Subir límite mensual', 'Quitar límite mensual'])
  })

  it('invites to send only once both exhausted limits are lifted', async () => {
    const { changeSpendLimit } = renderNotice({ spending: reading(5, 1200), limits: [session, month] })
    fireEvent.click(screen.getByRole('button', { name: 'Subir límite' }))
    await screen.findByText('Límite actual de esta sesión: $10,00.')
    expect(screen.queryByText(/Envía tu mensaje/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar límite mensual' }))
    await screen.findByText('Límite actual de esta sesión: $10,00. Ya no hay límite de gasto mensual. Envía tu mensaje cuando quieras.')
    expect(changeSpendLimit).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('offers a limit reached after the turn, and keeps its outcome', async () => {
    renderNotice({ spending: reading(10, 1200) })
    expect(statuses()[0]).toBe(
      `Límite de gasto alcanzadoEsta sesión: $5,02 de $5,00. Este mes: $1234,50 de $1200,00. ${monthResetText(spanish, Date.UTC(2027, 0, 1))}`)
    expect(statuses().at(-1)).toBe('Límite actual de esta sesión: $10,00.')
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Subir límite mensual', 'Quitar límite mensual'])
    fireEvent.click(screen.getByRole('button', { name: 'Quitar límite mensual' }))
    await screen.findByText('Límite actual de esta sesión: $10,00. Ya no hay límite de gasto mensual. Envía tu mensaje cuando quieras.')
    expect(statuses()[0]).toBe('Límite de gasto alcanzadoEsta sesión: $5,02 de $5,00.')
  })

  it('moves the focus to the outcome, away from the text box that holds the message', async () => {
    renderNotice({ spending: reading(5) })
    field().focus()
    fireEvent.submit(field())
    const outcome = await screen.findByText(/^Límite actual de esta sesión/)
    await waitFor(() => { expect(document.activeElement).toBe(outcome) })
  })

  it('leaves the focus where the person moved it during the change', async () => {
    const elsewhere = document.body.appendChild(document.createElement('button'))
    try {
      renderNotice({ spending: reading(5) })
      fireEvent.submit(field())
      elsewhere.focus()
      await screen.findByText(/^Límite actual de esta sesión/)
      expect(document.activeElement).toBe(elsewhere)
    } finally {
      elsewhere.remove()
    }
  })

  it('ignores a repeated request while the change is pending, then reports a failure', async () => {
    const answer = Promise.withResolvers<SpendSummaryReading | undefined>()
    const { changeSpendLimit } = renderNotice({ spending: reading(5), change: () => answer.promise })
    fireEvent.submit(field())
    fireEvent.submit(field())
    fireEvent.click(screen.getByRole('button', { name: 'Quitar límite' }))
    expect(changeSpendLimit).toHaveBeenCalledTimes(1)
    expect(field().readOnly).toBe(true)
    await act(async () => { answer.resolve(undefined); await answer.promise })
    expect(screen.getByRole('alert').textContent).toBe('No se pudo cambiar el límite. Inténtalo de nuevo o usa /budget <monto>.')
    expect(field().readOnly).toBe(false)
  })

  it('says the new limit is too low when other spend passed it meanwhile', async () => {
    renderNotice({ spending: reading(5), change: async () => reading(5.01) })
    fireEvent.submit(field())
    expect((await screen.findByRole('alert')).textContent).toBe('Escribe $5,03 o más. Esta sesión ya gastó $5,02.')
  })

  it('replaces the controls when the limit changes elsewhere, and offers them again when it is reached again', () => {
    const { store } = renderNotice({ spending: 'loading' })
    expect(screen.queryByRole('textbox')).toBeNull()
    act(() => { store.set(reading(5)) })
    expect(field()).toBeTruthy()
    act(() => { store.set(reading(undefined)) })
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(statuses().at(-1)).toBe('Esta sesión ya no tiene límite de gasto. Envía tu mensaje cuando quieras.')
    act(() => { store.set(reading(4)) })
    expect(field()).toBeTruthy()
  })

  it('leaves an earlier notice without controls even while the limit is reached', () => {
    renderNotice({ spending: reading(5), latest: false })
    expect(statuses()).toEqual(['Límite de gasto alcanzadoEsta sesión: $5,02 de $5,00.'])
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('heading of a closed turn', () => {
  /** Render the heading of a turn that opened at seq 1, ended with `reason`, and whose first recorded work, if any, is at `anchor`. */
  const heading = (anchor: number, reason: object, startLoaded = true) => {
    const start = startLoaded ? { seq: 1, time: 1_000 } : undefined
    const turn = { turn: 1, status: 'closed', start, end: { seq: 9, time: 13_000, data: { reason } } }
    const props: ChatNodeViewProps<'turn-process'> = {
      node: { location: { kind: 'turn', turn }, data: { turn: 1, controlAnchorSeq: anchor, messageCount: 0, toolCallCount: 0, subagentCount: 0 } },
      turnProcess: { foldable: false, hasContent: false, open: true, setOpen: vi.fn() }, t: spanish,
    } as never
    const { container } = render(<TurnProcessNodeView {...props} />)
    return {
      label: container.querySelector('[data-turn-process]')?.textContent ?? null,
      announcement: container.querySelector('[role="status"]')?.textContent ?? null,
    }
  }
  const limit = { kind: 'error', error: { code: 'SPEND_LIMIT', message: 'limit reached', spendLimits: [session] } }

  it('gives way to the notice only when the limit stopped the turn before it did anything', () => {
    expect(heading(1, limit)).toEqual({ label: null, announcement: null })
    expect(heading(4, limit)).toEqual({ label: 'Detenido por el límite', announcement: 'Detenido por el límite' })
  })

  it.each([
    ['a failure', { kind: 'error', error: { code: 'AUTH', message: 'invalid key' } }, 'Falló'],
    ['a stop by the person', { kind: 'aborted', reason: 'user' }, 'Detenido'],
    ['an interruption', { kind: 'interrupted' }, 'Detenido'],
  ])('names %s instead of the elapsed time, in the label and in the announcement', (_name, reason, text) => {
    expect(heading(1, reason)).toEqual({ label: text, announcement: text })
  })

  it('shows the elapsed time of other endings, and announces the ending without it', () => {
    expect(heading(1, { kind: 'completed' })).toEqual({ label: 'Completado en 12 s', announcement: 'Completado' })
    expect(heading(1, { kind: 'max-tokens' })).toEqual({ label: 'Completado en 12 s', announcement: 'Completado' })
  })

  it('leaves the elapsed time out when the start of the turn is not loaded', () => {
    expect(heading(1, { kind: 'completed' }, false)).toEqual({ label: 'Completado', announcement: 'Completado' })
  })
})
