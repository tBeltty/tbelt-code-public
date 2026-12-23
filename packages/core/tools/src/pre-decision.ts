/** Combination of `tools/pre-execute` decisions. @module */
import type { PreToolDecision } from './contracts.ts'

/** A `tools/pre-execute` decision that needs the user's approval. */
export type ToolAsk = Extract<PreToolDecision, { kind: 'ask' }>

/** Join the questions that have a text into one, without repeating a text. A text that ends a sentence needs no `;`. */
function joined(texts: readonly (string | undefined)[]): string {
  const [first = '', second] = new Set(texts.filter(text => text !== undefined && text !== ''))
  if (second === undefined) return first
  return `${first}${/[.!?]$/.test(first) ? '' : ';'} ${second}`
}

/**
 * Combine a listener's own question with the decision of the `tools/pre-execute` listeners after it.
 * @param own - the question of the calling listener.
 * @param later - the decision that `next()` returned.
 * @returns a later denial or cancellation unchanged; otherwise a question that holds the texts of both.
 */
export function askWithLater(own: ToolAsk, later: PreToolDecision): PreToolDecision {
  if (later.kind === 'deny' || later.kind === 'cancel') return later
  if (later.kind === 'allow') return own
  const asks = [own, later]
  const reason = joined(asks.map(ask => ask.reason ?? ask.displayReason?.en))
  const translated = asks.flatMap(ask => Object.keys(ask.displayReason ?? {}))
  const display = (locale: string): string =>
    joined(asks.map(({ displayReason, ...ask }) => displayReason?.[locale] ?? displayReason?.en ?? ask.reason))
  return {
    kind: 'ask',
    ...reason === '' ? {} : { reason },
    ...translated.length === 0
      ? {}
      : { displayReason: { ...Object.fromEntries(translated.map(locale => [locale, display(locale)])), en: display('en') } },
  }
}
