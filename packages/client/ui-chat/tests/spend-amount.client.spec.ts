/** Dollar amounts of the spending-limit notice: typed text, the least accepted limit, and the proposal. */
import { describe, expect, it } from 'vitest'
import { leastLimit, parseUsd, suggestedLimit } from '../src/client/chat/spend-amount.ts'

describe('typed amounts', () => {
  it.each([
    ['en-US', '10', 10], ['en-US', '$10.50', 10.5], ['en-US', '1,234.50', 1234.5], ['en-US', '10,000', 10_000], ['en-US', '10,5', 10.5], ['en-US', '.5', 0.5],
    ['es-ES', '10,50', 10.5], ['es-ES', '10.50', 10.5], ['es-ES', '1.234,50', 1234.5], ['es-ES', '1.234', 1234], ['es-ES', '10,', 10],
    ['fr-FR', '1\u202f234,50', 1234.5], ['fr-FR', '1 234,50 $', 1234.5], ['el-GR', '1.234.567,8', 1_234_567.8],
  ])('reads %s %s', (tag, text, amount) => {
    expect(parseUsd(tag, text)).toBe(amount)
  })

  it.each(['', '$', '-5', 'ten', '1.2.3', '1e3', ',', '5,0,0'])('rejects %j', (text) => {
    expect(parseUsd('es-ES', text)).toBeUndefined()
  })
})

it('names the first whole cent above the spend', () => {
  expect(leastLimit(5.02)).toBe(5.03)
  expect(leastLimit(5.024)).toBe(5.03)
  expect(leastLimit(5.018)).toBe(5.02)
  expect(leastLimit(0)).toBe(0.01)
})

it.each([
  [5.02, 5, 10], [18, 10, 20], [9.99, 2, 10], [10, 5, 20], [45, 3, 50], [1000, 1, 2000],
  [0, 0, 1], [0.004, 0.001, 0.01], [0.03, 0.01, 0.05],
])('proposes a limit above a spend of %d with a limit of %d', (spent, limit, proposal) => {
  expect(suggestedLimit(spent, limit)).toBe(proposal)
  expect(suggestedLimit(spent, limit)).toBeGreaterThan(spent)
})
