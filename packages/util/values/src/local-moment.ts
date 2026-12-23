/** Calendar boundaries in UTC, and instants as a reader's own clock shows them. */

/** A day and a time of day, ready to place in a sentence. */
export interface LocalMoment {
  /** Day and month name, such as `December 31`. */
  readonly date: string
  /** Clock time, such as `7:00 PM`, joined by no-break spaces so that no line splits it. */
  readonly time: string
  /** Whether the clock shows an hour of one, which Spanish names in the singular. */
  readonly atOne: boolean
}

/**
 * Find the first instant of the UTC calendar month after a timestamp.
 * @param at - epoch milliseconds.
 * @returns epoch milliseconds of the next month's start.
 */
export function nextUtcMonth(at: number): number {
  const date = new Date(at)
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
}

/**
 * Write an instant as a day and a time in one language.
 * @param tag - well-formed BCP-47 tag of the app's language.
 * @param at - epoch milliseconds.
 * @param timeZone - IANA zone; absent means the device's zone.
 * @returns the localized day, time, and whether the hour is one.
 */
export function localMoment(tag: string, at: number, timeZone?: string): LocalMoment {
  const language = new Intl.Locale(tag).language
  const zone = timeZone === undefined ? {} : { timeZone }
  const date = new Intl.DateTimeFormat(tag, { month: 'long', day: 'numeric', ...zone }).formatToParts(at)
    // French writes the first day of a month as an ordinal, which Intl does not.
    .map(part => language === 'fr' && part.type === 'day' && part.value === '1' ? '1er' : part.value).join('')
  const clock = new Intl.DateTimeFormat(tag, {
    hour: 'numeric', minute: '2-digit',
    // The app's Spanish serves Latin America, where the clock has twelve hours; the tag alone gives Spain's.
    ...language === 'es' ? { hour12: true } : {},
    ...zone,
  }).formatToParts(at)
  return {
    date,
    time: clock.map(part => part.value).join('').replace(/\s/gu, '\u00a0'),
    atOne: clock.some(part => part.type === 'hour' && part.value === '1'),
  }
}

/**
 * End a sentence that may finish in an abbreviation such as `p. m.`.
 * @param sentence - text without its final period.
 * @returns the text with exactly one final period.
 */
export function endSentence(sentence: string): string {
  return sentence.endsWith('.') ? sentence : `${sentence}.`
}
