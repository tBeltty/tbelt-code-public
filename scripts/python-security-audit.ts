/**
 * Audit the pinned Python packages against the OSV database: the runtime that
 * Desktop and the Python SDK bundle (`primary-runtime/lock.json`) and the SDK
 * environment (`python/sdk/uv.lock`). `pnpm audit` covers neither.
 *
 * `python-security-audit-exceptions.json` may accept an advisory that has no
 * fixed release. Each accepted advisory is printed as a warning on every run.
 * An exception fails the audit once its review date passes, a fixed release
 * exists, or it matches no current advisory. Uses only Node built-ins, so the
 * audit job needs no install.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const OSV = 'https://api.osv.dev/v1'
const REQUEST_TIMEOUT_MS = 30_000
/** Longest time an exception may stand before someone reviews it again. */
const MAX_REVIEW_DAYS = 90
const DAY_MS = 86_400_000

/** One pinned PyPI distribution. */
export interface PythonPackage {
  readonly name: string
  readonly version: string
}

/** One OSV advisory that affects a pinned package. */
export interface PythonAdvisory extends PythonPackage {
  /** The OSV id followed by its aliases, such as the CVE. */
  readonly ids: readonly string[]
  readonly summary: string
  /** Releases that fix it; empty when none exists. */
  readonly fixed: readonly string[]
}

/** One accepted advisory without a fixed release. Dates are UTC `YYYY-MM-DD`. */
export interface AuditException {
  readonly id: string
  readonly package: string
  readonly version: string
  readonly accepted: string
  readonly reviewBy: string
  readonly reason: string
}

/** Result lines of one audit; any failure fails the job. */
export interface PythonAuditReport {
  readonly failures: readonly string[]
  readonly accepted: readonly string[]
}

/** Sends one JSON request: POST when a body is given, otherwise GET. */
export type JsonRequest = (url: string, body?: object) => Promise<unknown>

const normalize = (name: string): string => name.toLowerCase().replace(/[-_.]+/g, '-')

function record(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${label} must be an object`)
  return Object.fromEntries(Object.entries(value))
}

function list(value: unknown, label: string): unknown[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`)
  return Array.from<unknown>(value)
}

function text(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} must be a non-empty string`)
  return value
}

function day(value: unknown, label: string): string {
  const date = text(value, label)
  const time = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) throw new Error(`${label} must be a YYYY-MM-DD date`)
  return date
}

/**
 * Read the exception file and reject incomplete or open-ended entries.
 * @param source - JSON text of the exception file.
 * @returns the validated exceptions.
 * @throws when a field is missing or the review date is not within 90 days of acceptance.
 */
export function parseExceptions(source: string): AuditException[] {
  const root = record(JSON.parse(source), 'exception file')
  if (root.exceptions === undefined) throw new Error('exception file must list exceptions')
  return list(root.exceptions, 'exceptions').map((value, index) => {
    const label = `exceptions[${index}]`
    const entry = record(value, label)
    const accepted = day(entry.accepted, `${label}.accepted`)
    const reviewBy = day(entry.reviewBy, `${label}.reviewBy`)
    const days = (Date.parse(reviewBy) - Date.parse(accepted)) / DAY_MS
    if (days <= 0 || days > MAX_REVIEW_DAYS) throw new Error(`${label}.reviewBy must fall within ${MAX_REVIEW_DAYS} days after accepted`)
    return {
      id: text(entry.id, `${label}.id`),
      package: normalize(text(entry.package, `${label}.package`)),
      version: text(entry.version, `${label}.version`),
      accepted,
      reviewBy,
      reason: text(entry.reason, `${label}.reason`),
    }
  })
}

/**
 * Collect the distinct PyPI pins of both lock files.
 * @param runtimeLock - JSON text of `primary-runtime/lock.json`.
 * @param uvLock - TOML text of `python/sdk/uv.lock`; packages without a registry source are skipped.
 * @returns the pins, sorted by name and version.
 */
export function pinnedPackages(runtimeLock: string, uvLock: string): PythonPackage[] {
  const pins = new Map<string, PythonPackage>()
  const add = (name: string, version: string): void => {
    pins.set(`${normalize(name)}@${version}`, { name: normalize(name), version })
  }
  const runtime = record(record(JSON.parse(runtimeLock), 'runtime lock').pythonPackages, 'runtime lock pythonPackages')
  for (const [name, version] of Object.entries(runtime)) add(name, text(version, `runtime lock ${name}`))
  for (const block of uvLock.split('[[package]]').slice(1)) {
    const name = /^name = "([^"]+)"$/m.exec(block)?.[1]
    const version = /^version = "([^"]+)"$/m.exec(block)?.[1]
    if (name === undefined || version === undefined) throw new Error('uv.lock has a package without a name or version')
    if (/^source = \{ registry = /m.test(block)) add(name, version)
  }
  if (pins.size === 0) throw new Error('the lock files pin no Python package')
  return [...pins.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, pin]) => pin)
}

function fixedReleases(advisory: Record<string, unknown>, name: string): string[] {
  const fixed = new Set<string>()
  for (const value of list(advisory.affected, 'affected')) {
    const affected = record(value, 'affected entry')
    const target = record(affected.package, 'affected package')
    if (target.ecosystem !== 'PyPI' || normalize(text(target.name, 'affected package name')) !== name) continue
    for (const range of list(affected.ranges, 'ranges')) {
      const { type, events } = record(range, 'range')
      if (type !== 'ECOSYSTEM') continue
      for (const event of list(events, 'events')) {
        const release = record(event, 'event').fixed
        if (release !== undefined) fixed.add(text(release, 'fixed release'))
      }
    }
  }
  return [...fixed]
}

/**
 * Ask OSV which advisories affect the pins.
 * @param pins - packages to look up.
 * @param request - JSON transport.
 * @returns every advisory that is not withdrawn, once per affected pin.
 * @throws when OSV answers with an incomplete result.
 */
export async function findAdvisories(pins: readonly PythonPackage[], request: JsonRequest): Promise<PythonAdvisory[]> {
  const answer = record(await request(`${OSV}/querybatch`, {
    queries: pins.map(({ name, version }) => ({ package: { ecosystem: 'PyPI', name }, version })),
  }), 'OSV batch')
  const results = list(answer.results, 'OSV results')
  if (results.length !== pins.length) throw new Error(`OSV answered ${results.length} of ${pins.length} queries`)
  const found = await Promise.all(pins.map(async (pin, index) => {
    const result = record(results[index], 'OSV result')
    if (result.next_page_token !== undefined) throw new Error(`OSV truncated the advisories of ${pin.name} ${pin.version}`)
    return Promise.all(list(result.vulns, 'OSV vulns').map(async (value) => {
      const id = text(record(value, 'OSV vuln').id, 'OSV id')
      const advisory = record(await request(`${OSV}/vulns/${encodeURIComponent(id)}`), id)
      if (advisory.withdrawn !== undefined) return []
      return [{
        ...pin,
        ids: [id, ...list(advisory.aliases, `${id} aliases`).map(alias => text(alias, `${id} alias`))],
        summary: typeof advisory.summary === 'string' ? advisory.summary : 'no summary',
        fixed: fixedReleases(advisory, pin.name),
      }]
    }))
  }))
  return found.flat(2)
}

/**
 * Decide which advisories fail the audit.
 * @param advisories - advisories that affect the pins.
 * @param exceptions - accepted advisories.
 * @param today - current UTC date, `YYYY-MM-DD`; an exception still holds on its review date.
 * @returns the failures and the advisories that an exception accepts.
 */
export function evaluate(advisories: readonly PythonAdvisory[], exceptions: readonly AuditException[], today: string): PythonAuditReport {
  const failures: string[] = []
  const accepted: string[] = []
  const used = new Set<AuditException>()
  for (const advisory of advisories) {
    const subject = `${advisory.name} ${advisory.version}: ${advisory.ids[0]} (${advisory.summary})`
    const exception = exceptions.find(entry =>
      entry.package === advisory.name && entry.version === advisory.version && advisory.ids.includes(entry.id))
    if (exception !== undefined) used.add(exception)
    if (advisory.fixed.length > 0) {
      failures.push(`${subject} is fixed in ${advisory.fixed.join(', ')}; upgrade${exception === undefined ? '' : ' and remove its exception'}`)
    } else if (exception === undefined) {
      failures.push(`${subject} has no fixed release and no exception`)
    } else if (today > exception.reviewBy) {
      failures.push(`${subject}: its exception expired on ${exception.reviewBy}; review it again`)
    } else {
      accepted.push(`${subject} is accepted until ${exception.reviewBy}: ${exception.reason}`)
    }
  }
  for (const exception of exceptions) {
    if (!used.has(exception)) {
      failures.push(`the exception for ${exception.package} ${exception.version} ${exception.id} matches no current advisory; remove it`)
    }
  }
  return { failures, accepted }
}

async function requestJson(url: string, body?: object): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.json()
}

if (import.meta.main) {
  const read = (path: string): string => readFileSync(join(import.meta.dirname, path), 'utf8')
  const exceptions = parseExceptions(read('python-security-audit-exceptions.json'))
  const pins = pinnedPackages(read('primary-runtime/lock.json'), read('../python/sdk/uv.lock'))
  const report = evaluate(await findAdvisories(pins, requestJson), exceptions, new Date().toISOString().slice(0, 10))
  for (const line of report.accepted) console.log(`::warning title=Accepted Python advisory::${line}`)
  for (const line of report.failures) console.log(`::error title=Python advisory::${line}`)
  console.log(`python-security-audit: ${pins.length} packages, ${report.accepted.length} accepted, ${report.failures.length} failed`)
  if (report.failures.length > 0) process.exitCode = 1
}
