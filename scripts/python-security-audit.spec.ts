import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { evaluate, findAdvisories, parseExceptions, pinnedPackages } from './python-security-audit.ts'
import type { AuditException, PythonAdvisory } from './python-security-audit.ts'

const exception: AuditException = {
  id: 'GHSA-1', package: 'pillow', version: '13.0.0', accepted: '2026-12-22', reviewBy: '2027-01-21', reason: 'not reachable',
}
const advisory: PythonAdvisory = { name: 'pillow', version: '13.0.0', ids: ['GHSA-1', 'CVE-1'], summary: 'crash', fixed: [] }
const file = (change: Record<string, unknown> = {}): string => JSON.stringify({ exceptions: [{ ...exception, ...change }] })

describe('evaluate', () => {
  it('fails an advisory without an exception', () => {
    expect(evaluate([advisory], [], '2026-12-22')).toEqual({
      failures: ['pillow 13.0.0: GHSA-1 (crash) has no fixed release and no exception'], accepted: [],
    })
  })

  it('accepts an advisory through its review date and reports the reason', () => {
    expect(evaluate([advisory], [exception], '2027-01-21')).toEqual({
      failures: [], accepted: ['pillow 13.0.0: GHSA-1 (crash) is accepted until 2027-01-21: not reachable'],
    })
  })

  it('matches an exception by alias', () => {
    expect(evaluate([{ ...advisory, ids: ['PYSEC-1', 'GHSA-1'] }], [exception], '2026-12-22').failures).toEqual([])
  })

  it('fails once the review date has passed', () => {
    expect(evaluate([advisory], [exception], '2027-01-22').failures)
      .toEqual(['pillow 13.0.0: GHSA-1 (crash): its exception expired on 2027-01-21; review it again'])
  })

  it('fails an excepted advisory once a fixed release exists', () => {
    expect(evaluate([{ ...advisory, fixed: ['13.0.1'] }], [exception], '2026-12-22').failures)
      .toEqual(['pillow 13.0.0: GHSA-1 (crash) is fixed in 13.0.1; upgrade and remove its exception'])
  })

  it('fails an exception that covers another version or matches nothing', () => {
    expect(evaluate([], [exception], '2026-12-22').failures)
      .toEqual(['the exception for pillow 13.0.0 GHSA-1 matches no current advisory; remove it'])
    expect(evaluate([{ ...advisory, version: '13.1.0' }], [exception], '2026-12-22').failures).toHaveLength(2)
  })
})

describe('parseExceptions', () => {
  it('reads the committed file', () => {
    const committed = readFileSync(join(import.meta.dirname, 'python-security-audit-exceptions.json'), 'utf8')
    expect(parseExceptions(committed).map(entry => entry.id)).toEqual(['GHSA-rr9w-vmjp-9cg9'])
  })

  it('normalizes the package name', () => {
    expect(parseExceptions(file({ package: 'Typing_Extensions' }))[0]?.package).toBe('typing-extensions')
  })

  it.each([
    ['reason', { reason: ' ' }, 'exceptions[0].reason must be a non-empty string'],
    ['date', { reviewBy: '2027-02-30' }, 'exceptions[0].reviewBy must be a YYYY-MM-DD date'],
    ['long review period', { reviewBy: '2027-03-23' }, 'exceptions[0].reviewBy must fall within 90 days after accepted'],
    ['review before acceptance', { reviewBy: '2026-12-22' }, 'exceptions[0].reviewBy must fall within 90 days after accepted'],
  ])('rejects an invalid %s', (_name, change, message) => {
    expect(() => parseExceptions(file(change))).toThrow(message)
  })

  it('rejects a file without the list', () => {
    expect(() => parseExceptions('{}')).toThrow('exception file must list exceptions')
  })
})

describe('pinnedPackages', () => {
  it('merges both locks and skips packages without a registry source', () => {
    const uv = [
      'version = 1',
      '[[package]]\nname = "pillow"\nversion = "13.0.0"\nsource = { registry = "https://pypi.org/simple" }',
      '[[package]]\nname = "pytest"\nversion = "9.1.1"\nsource = { registry = "https://pypi.org/simple" }',
      '[[package]]\nname = "sdk"\nversion = "0.0.0"\nsource = { editable = "." }',
    ].join('\n\n')
    expect(pinnedPackages('{"pythonPackages":{"Pillow":"13.0.0","et_xmlfile":"2.0.0"}}', uv)).toEqual([
      { name: 'et-xmlfile', version: '2.0.0' }, { name: 'pillow', version: '13.0.0' }, { name: 'pytest', version: '9.1.1' },
    ])
  })
})

describe('findAdvisories', () => {
  const pins = [{ name: 'pillow', version: '13.0.0' }, { name: 'six', version: '1.17.0' }]
  const affected = (events: object[]) => [
    { package: { ecosystem: 'PyPI', name: 'Pillow' }, ranges: [{ type: 'GIT', events: [{ fixed: 'abc' }] }, { type: 'ECOSYSTEM', events }] },
    { package: { ecosystem: 'npm', name: 'pillow' }, ranges: [{ type: 'ECOSYSTEM', events: [{ fixed: '9' }] }] },
  ]
  const osv = (results: object[], details: Record<string, object> = {}) => (url: string): Promise<unknown> =>
    Promise.resolve(url.endsWith('/querybatch') ? { results } : details[url.slice(url.lastIndexOf('/') + 1)])

  it('returns the advisories of each pin with their fixed releases', async () => {
    const request = osv([{ vulns: [{ id: 'GHSA-1' }, { id: 'GHSA-2' }, { id: 'GHSA-3' }] }, {}], {
      'GHSA-1': { aliases: ['CVE-1'], summary: 'crash', affected: affected([{ introduced: '0' }, { last_affected: '13.0.0' }]) },
      'GHSA-2': { affected: affected([{ introduced: '0' }, { fixed: '13.0.1' }]) },
      'GHSA-3': { withdrawn: '2026-01-01T00:00:00Z' },
    })
    expect(await findAdvisories(pins, request)).toEqual([
      advisory, { name: 'pillow', version: '13.0.0', ids: ['GHSA-2'], summary: 'no summary', fixed: ['13.0.1'] },
    ])
  })

  it('rejects an incomplete answer', async () => {
    await expect(findAdvisories(pins, osv([{}]))).rejects.toThrow('OSV answered 1 of 2 queries')
    await expect(findAdvisories(pins, osv([{ next_page_token: 'x' }, {}]))).rejects.toThrow('OSV truncated the advisories of pillow 13.0.0')
  })
})
