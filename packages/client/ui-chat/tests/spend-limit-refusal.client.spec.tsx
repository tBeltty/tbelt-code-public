// @vitest-environment jsdom
/** A turn refused by a spending limit states the limit and its figures in the app's language. */
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { el as commonEl } from '@deepseek-ai/dsh-client-locale/src/locales/el.ts'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { es as commonEs } from '@deepseek-ai/dsh-client-locale/src/locales/es.ts'
import { fr as commonFr } from '@deepseek-ai/dsh-client-locale/src/locales/fr.ts'
import type { TurnErrorNode } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { TurnErrorItem } from '../src/client/chat/MessageItem.tsx'
import { el, en, es, fr } from '../src/client/locale.ts'

afterEach(cleanup)

const session = { scope: 'session', spentUsd: 5.024, limitUsd: 5 } as const
const month = { scope: 'month', spentUsd: 1234.5, limitUsd: 1200 } as const
const refusal = (fields: Partial<TurnErrorNode>): TurnErrorNode => ({
  kind: 'turn-error', seq: 2, time: 2_000, turn: 1, step: 0,
  message: 'This session reached its spend limit: $5.02 spent of $5.00.', code: 'SPEND_LIMIT', ...fields,
})

it.each([
  ['en', makeTranslate(en, commonEn),
    'This session reached its spend limit: $5.02 spent of $5.00. Raise it with /budget <usd> or remove it with /budget off.',
    'This month reached its spend limit: $1,234.50 spent of $1,200.00 (UTC calendar month). Raise it with /budget month <usd>, remove it with /budget month off, or change it in Settings, under Spending.'],
  ['es', makeTranslate(es, commonEs),
    'Esta sesión llegó a su límite de gasto: $5,02 de $5,00. Súbelo con /budget <monto> o quítalo con /budget off.',
    'Este mes llegó a su límite de gasto: $1234,50 de $1200,00 (mes calendario en UTC). Súbelo con /budget month <monto>, quítalo con /budget month off o cámbialo en Ajustes, en Gasto.'],
  ['fr', makeTranslate(fr, commonFr),
    'Cette session a atteint sa limite de dépenses\u00a0: $5,02 sur $5,00. Augmentez-la avec /budget <montant> ou supprimez-la avec /budget off.',
    'Ce mois-ci a atteint sa limite de dépenses\u00a0: $1\u202f234,50 sur $1\u202f200,00 (mois calendaire UTC). Augmentez-la avec /budget month <montant>, supprimez-la avec /budget month off ou modifiez-la dans Paramètres, sous Dépenses.'],
  ['el', makeTranslate(el, commonEl),
    'Αυτή η συνεδρία έφτασε το όριο δαπανών της: $5,02 από $5,00. Αυξήστε το με /budget <ποσό> ή καταργήστε το με /budget off.',
    'Αυτός ο μήνας έφτασε το όριο δαπανών του: $1.234,50 από $1.200,00 (ημερολογιακός μήνας UTC). Αυξήστε το με /budget month <ποσό>, καταργήστε το με /budget month off ή αλλάξτε το στις Ρυθμίσεις, στην ενότητα Δαπάνες.'],
] as const)('states each reached limit in the language of the app (%s)', (_locale, t, sessionText, monthText) => {
  render(<TurnErrorItem node={refusal({ spendLimits: [session, month] })} t={t} />)
  expect(screen.getByRole('status').textContent).toBe(`${t('message.turnError')}${sessionText} ${monthText}SPEND_LIMIT`)
})

it('shows the recorded message of a refusal written before the limits were recorded', () => {
  render(<TurnErrorItem node={refusal({})} t={makeTranslate(es, commonEs)} />)
  expect(screen.getByText('This session reached its spend limit: $5.02 spent of $5.00.')).toBeTruthy()
})
