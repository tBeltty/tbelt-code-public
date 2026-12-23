/** Every dictionary passes the same values to the reader as the English one. */
import { describe, expect, it } from 'vitest'
import { el, en, es, fr } from '../src/client/locales.ts'

const placeholders = (text: string): string[] => (text.match(/\{\w+\}/gu) ?? []).sort()
const used = (texts: Record<string, string>): Record<string, string[]> =>
  Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, placeholders(text)]))

describe('plugin manager dictionaries', () => {
  it.each([['es', es], ['el', el], ['fr', fr]] as const)('keeps every placeholder of the English text in %s', (_locale, dictionary) => {
    expect(used(dictionary)).toEqual(used(en))
  })
})
