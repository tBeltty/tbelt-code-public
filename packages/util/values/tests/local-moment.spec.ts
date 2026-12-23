import { expect, it } from 'vitest'
import { endSentence, localMoment, nextUtcMonth } from '../src/index.ts'

const NEW_YEAR = Date.UTC(2027, 0, 1)

it('starts the next month at its first UTC instant', () => {
  expect(nextUtcMonth(Date.UTC(2026, 11, 22, 20))).toBe(NEW_YEAR)
  expect(nextUtcMonth(Date.UTC(2026, 11, 31, 23, 59, 59, 999))).toBe(NEW_YEAR)
  expect(nextUtcMonth(NEW_YEAR)).toBe(Date.UTC(2027, 1, 1))
})

it.each([
  ['en-US', 'America/Bogota', 'December 31', '7:00 PM', false],
  ['en-US', 'Europe/Paris', 'January 1', '1:00 AM', true],
  ['es-ES', 'America/Bogota', '31 de diciembre', '7:00 p. m.', false],
  ['es', 'Europe/Madrid', '1 de enero', '1:00 a. m.', true],
  ['fr-FR', 'America/Montreal', '31 décembre', '19:00', false],
  ['fr', 'Europe/Paris', '1er janvier', '1:00', true],
  ['el-GR', 'America/New_York', '31 Δεκεμβρίου', '7:00 μ.μ.', false],
  ['el', 'Europe/Athens', '1 Ιανουαρίου', '2:00 π.μ.', false],
])('writes the day and time of a language (%s, %s)', (tag, zone, date, time, atOne) => {
  // No-break spaces keep the clock time on one line.
  expect(localMoment(tag, NEW_YEAR, zone)).toEqual({ date, time: time.replaceAll(' ', '\u00a0'), atOne })
})

it("uses the device's zone when none is given", () => {
  const { timeZone } = new Intl.DateTimeFormat().resolvedOptions()
  expect(localMoment('en-US', NEW_YEAR)).toEqual(localMoment('en-US', NEW_YEAR, timeZone))
})

it('ends a sentence with one period', () => {
  expect(endSentence('at 19:00')).toBe('at 19:00.')
  expect(endSentence('a las 7:00 p. m.')).toBe('a las 7:00 p. m.')
})
