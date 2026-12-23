/** Dollar amounts of the spending-limit notice: display, entry in the app's number format, and the proposed limit. */
import { decimalMark, formatNumber } from '@deepseek-ai/dsh-client-ui-primitives/client'

/** Round to whole cents. */
function toCents(amount: number): number {
  return Math.round(amount * 100) / 100
}

/**
 * Format an amount in US dollars to the cent.
 * @param tag - language tag from `format.locale`.
 * @param amount - amount in US dollars.
 * @returns the amount with a leading `$`.
 */
export function formatUsd(tag: string, amount: number): string {
  return `$${formatNumber(tag, amount, 2)}`
}

/**
 * Read an amount typed in the app's number format. The other mark also counts
 * as a decimal mark unless it separates groups of three digits.
 * @param tag - language tag from `format.locale`.
 * @param text - typed text, with an optional `$` and spaces.
 * @returns the amount, or undefined when the text is not one non-negative number.
 */
export function parseUsd(tag: string, text: string): number | undefined {
  const mark = decimalMark(tag)
  const group = mark === ',' ? '.' : ','
  const compact = text.replace(/[\s$]/gu, '')
  const grouped = new RegExp(`^\\d{1,3}(?:[${group}]\\d{3})+(?:[${mark}]\\d*)?$`, 'u')
  const plain = grouped.test(compact) ? compact.replaceAll(group, '') : compact
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/u.test(plain)) return undefined
  return Number(plain.replace(',', '.'))
}

/**
 * Smallest limit in whole cents that lets the next model step run.
 * @param spentUsd - spend so far in US dollars.
 * @returns the first whole-cent amount above the spend.
 */
export function leastLimit(spentUsd: number): number {
  const cents = toCents(spentUsd)
  return cents > spentUsd ? cents : toCents(cents + 0.01)
}

/**
 * Propose a limit above the spend: twice the reached limit, or the next round
 * amount (1, 2 or 5 times a power of ten) when that is not above the spend.
 * @param spentUsd - spend so far in US dollars.
 * @param limitUsd - the reached limit in US dollars.
 * @returns a limit greater than `spentUsd`, in whole cents.
 */
export function suggestedLimit(spentUsd: number, limitUsd: number): number {
  const doubled = toCents(limitUsd * 2)
  if (doubled > spentUsd) return doubled
  if (spentUsd <= 0) return 1
  const scale = 10 ** Math.floor(Math.log10(spentUsd))
  const round = [1, 2, 5, 10].map(step => toCents(step * scale)).find(amount => amount > spentUsd)
  return round ?? leastLimit(spentUsd)
}
