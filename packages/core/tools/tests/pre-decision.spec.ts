/** Combination of one listener's question with the decision of the listeners after it. */
import { describe, expect, it } from 'vitest'
import { askWithLater } from '@deepseek-ai/dsh-tools/pipeline'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'

describe('askWithLater', () => {
  it('keeps a later denial or cancellation unchanged', () => {
    const denial: PreToolDecision = { kind: 'deny', reason: 'blocked', info: { name: 'HookError', code: 'HOOK_DENIED' } }
    expect(askWithLater({ kind: 'ask', reason: 'own' }, denial)).toBe(denial)
    expect(askWithLater({ kind: 'ask', reason: 'own' }, { kind: 'cancel' })).toEqual({ kind: 'cancel' })
  })

  it('keeps its own question when the later listeners allow the call', () => {
    const own = { kind: 'ask', reason: 'own', displayReason: { en: 'Own' } } as const
    expect(askWithLater(own, { kind: 'allow' })).toBe(own)
  })

  it('joins both reasons, and gives a repeated one once', () => {
    expect(askWithLater({ kind: 'ask', reason: 'own' }, { kind: 'ask', reason: 'later' })).toEqual({ kind: 'ask', reason: 'own; later' })
    expect(askWithLater({ kind: 'ask', reason: 'Own.' }, { kind: 'ask', reason: 'later' })).toEqual({ kind: 'ask', reason: 'Own. later' })
    expect(askWithLater({ kind: 'ask', reason: 'same' }, { kind: 'ask', reason: 'same' })).toEqual({ kind: 'ask', reason: 'same' })
  })

  it('gives the only reason when one question has none, and no reason when neither has one', () => {
    expect(askWithLater({ kind: 'ask' }, { kind: 'ask', reason: 'later' })).toEqual({ kind: 'ask', reason: 'later' })
    expect(askWithLater({ kind: 'ask', reason: 'own' }, { kind: 'ask', reason: '' })).toEqual({ kind: 'ask', reason: 'own' })
    expect(askWithLater({ kind: 'ask' }, { kind: 'ask' })).toEqual({ kind: 'ask' })
  })

  it('holds the text of both questions in every language that one of them has', () => {
    const spanish = { kind: 'ask', reason: 'own', displayReason: { en: 'Own', es: 'Propio' } } as const
    expect(askWithLater(spanish, { kind: 'ask', reason: 'later' })).toEqual({
      kind: 'ask', reason: 'own; later', displayReason: { en: 'Own; later', es: 'Propio; later' },
    })
    expect(askWithLater(spanish, { kind: 'ask', displayReason: { en: 'Later', fr: 'Ensuite' } })).toEqual({
      kind: 'ask', reason: 'own; Later', displayReason: { en: 'Own; Later', es: 'Propio; Later', fr: 'Own; Ensuite' },
    })
  })
})
