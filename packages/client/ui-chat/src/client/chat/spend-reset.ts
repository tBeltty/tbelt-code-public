/** When the monthly spending limit starts over, as the reader's own clock shows it. */
import { localeTag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { endSentence, localMoment } from '@deepseek-ai/dsh-util-values'
import type { ChatViewSlotProps } from '../contract/slots.ts'

/**
 * State when the monthly limit starts over.
 * @param t - Chat translator.
 * @param at - epoch milliseconds of the reset.
 * @param timeZone - IANA zone; absent means the device's zone.
 * @returns one sentence with the local day and time in the app's language.
 */
export function monthResetText(t: ChatViewSlotProps['t'], at: number, timeZone?: string): string {
  const { date, time, atOne } = localMoment(localeTag(t('format.locale')), at, timeZone)
  return endSentence(t(atOne ? 'message.spendLimit.monthResetsAtOne' : 'message.spendLimit.monthResets', { date, time }))
}
