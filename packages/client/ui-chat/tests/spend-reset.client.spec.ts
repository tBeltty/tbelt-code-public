/** The sentence of the spending-limit notice that names the monthly reset on the reader's clock. */
import { expect, it } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { el as commonEl } from '@deepseek-ai/dsh-client-locale/src/locales/el.ts'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'
import { es as commonEs } from '@deepseek-ai/dsh-client-locale/src/locales/es.ts'
import { fr as commonFr } from '@deepseek-ai/dsh-client-locale/src/locales/fr.ts'
import { monthResetText } from '../src/client/chat/spend-reset.ts'
import { el, en, es, fr } from '../src/client/locale.ts'

const translators = {
  en: makeTranslate(en, commonEn), es: makeTranslate(es, commonEs), fr: makeTranslate(fr, commonFr), el: makeTranslate(el, commonEl),
}
const NEW_YEAR = Date.UTC(2027, 0, 1)

it.each([
  ['en', 'America/Bogota', 'Resets on December 31 at 7:00 PM.'],
  ['en', 'Europe/Paris', 'Resets on January 1 at 1:00 AM.'],
  ['es', 'America/Bogota', 'Se reinicia el 31 de diciembre a las 7:00 p. m.'],
  ['es', 'Europe/Madrid', 'Se reinicia el 1 de enero a la 1:00 a. m.'],
  ['fr', 'America/Montreal', 'Réinitialisation le 31 décembre à 19:00.'],
  ['fr', 'Europe/Paris', 'Réinitialisation le 1er janvier à 1:00.'],
  ['el', 'America/New_York', 'Επαναφορά: 31 Δεκεμβρίου, 7:00 μ.μ.'],
  ['el', 'Europe/Athens', 'Επαναφορά: 1 Ιανουαρίου, 2:00 π.μ.'],
] as const)('states the local day and time (%s, %s)', (locale, zone, sentence) => {
  // The clock time carries no-break spaces.
  expect(monthResetText(translators[locale], NEW_YEAR, zone).replace(/\s/gu, ' ')).toBe(sentence)
})
