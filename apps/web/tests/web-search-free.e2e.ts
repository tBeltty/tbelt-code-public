// Web e2e scenario: choosing free search in the Web search settings while a
// provider key is stored. The next search leaves that provider unused, moves
// from the refusing Exa endpoint to DuckDuckGo, and its row names DuckDuckGo.
// The model stream is the web-search-round recording; both search services are
// loopback doubles.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { fixtureUserPrompts, launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, expandOwningTurnProcess, newEnglishPage, saveFailureShot } from './support.ts'

const FIXTURE = fileURLToPath(new URL('../../../snapshots/web/web-search-round/session.v3.jsonl', import.meta.url))
const PICKER_OVERLAY = fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url))
const RESULTS_PAGE = '<div class="result results_links"><a class="result__a" href="https://docs.example.test/free">Free result</a>'
  + '<a class="result__snippet" href="https://docs.example.test/free">Found without a key</a></div>'

/** Start the doubles: `/exa` refuses for rate limits and `/ddg` answers one result page. */
async function startSearchServices(paths: string[]): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    paths.push(request.url ?? '')
    request.resume()
    if (request.url === '/ddg') response.writeHead(200, { 'content-type': 'text/html' }).end(RESULTS_PAGE)
    else response.writeHead(429, { 'content-type': 'application/json' }).end('{"error":"rate limit"}')
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  return { server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

describe.skipIf(webSnapshotMode() === 'record')('web e2e: free web search', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let server: Server | undefined
  let overlayDir: string
  let tripwire: ReturnType<typeof watchConsole>
  const paths: string[] = []
  const events: SessionEvent[] = []

  beforeAll(async () => {
    const services = await startSearchServices(paths)
    server = services.server
    overlayDir = await mkdtemp(join(tmpdir(), 'dsh-free-search-'))
    const overlay = join(overlayDir, 'services.overlay.yml')
    await writeFile(overlay, [
      '- id: web-search-free', '  config:',
      `    exaUrl: ${services.origin}/exa`, `    duckduckgoUrl: ${services.origin}/ddg`, '    duckduckgoMinIntervalMs: 0', '',
    ].join('\n'))
    scaffold = await launchWebScaffold({
      extraOverlayPath: [PICKER_OVERLAY, overlay], replayFixture: FIXTURE, compareReplaySession: false, paceMs: 15,
    })
    await scaffold.ctx.credentials.set(credentialRef('BRAVE_API_KEY'), 'stored-key')
    scaffold.ctx.on('session/event', (_session, event: SessionEvent) => { events.push(event) })
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
    await new Promise<void>((resolve) => { if (server === undefined) resolve(); else server.close(() => { resolve() }) })
    await rm(overlayDir, { recursive: true, force: true })
  })

  it('stores the free choice from the first option and keeps the stored key', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-free-search-settings'))
    // The Plugins page keeps a card that leads to the page in Settings.
    await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
    await page.locator('[data-plugin-panel]').getByRole('button', { name: 'Web search', exact: true }).click()
    await page.locator('[data-plugin-panel]').getByRole('button', { name: 'Open in Settings', exact: true }).click()
    const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
    await settings.getByRole('heading', { name: 'Web search', level: 2, exact: true }).waitFor({ timeout: 10_000 })
    const form = settings.locator('[data-settings-page]')
    const free = form.getByRole('radio').first()
    await free.waitFor({ timeout: 10_000 })
    expect(await free.getAttribute('value')).toBe('free')
    // With a key stored and nothing chosen, that provider serves searches, so free search is not shown as chosen.
    await expect.poll(() => form.getByRole('radio').count()).toBe(5)
    await form.getByRole('radio', { name: 'Free, no key' }).click()
    await form.getByRole('button', { name: 'Save', exact: true }).click()
    const document = join(scaffold.harnessHome, 'profiles', 'scaffold', 'cordis.patch.yml')
    await expect.poll(() => readFile(document, 'utf8').catch(() => ''), { timeout: 10_000 }).toContain('searchProvider: free')
    expect(await scaffold.ctx.credentials.describe(credentialRef('BRAVE_API_KEY'))).toMatchObject({ configured: true })
    await page.keyboard.press('Escape')
    await settings.waitFor({ state: 'hidden' })
  })

  it('searches without the stored key and names the engine that answered', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-free-search-row'))
    await connectFreshWorkspace(page, scaffold.workspaceCwd)
    const [prompt] = fixtureUserPrompts(await readFile(FIXTURE, 'utf8'))
    if (prompt === undefined) throw new Error('the recording has no user prompt')
    const input = page.locator('[data-composer-input]').first()
    const settled = scaffold.whenTurnSettled()
    await input.fill(prompt)
    await input.press('Enter')
    await settled

    // Two queries, each refused by Exa and then answered by DuckDuckGo.
    expect(paths.toSorted()).toEqual(['/ddg', '/ddg', '/exa', '/exa'])
    const result = events.find((event): event is Extract<SessionEvent, { type: 'tool/result' }> => event.type === 'tool/result')
    expect(result?.data.meta).toEqual({
      sources: [{ url: 'https://docs.example.test/free', title: 'Free result', snippet: 'Found without a key' }],
      truncated: false,
      providers: ['ddg-html'],
    })
    const row = page.locator('[data-tool="web_search"]')
    // The finished turn folds its process a moment after it settles.
    await row.waitFor({ state: 'hidden', timeout: 10_000 })
    await expandOwningTurnProcess(page, row)
    await row.getByText('· DuckDuckGo', { exact: true }).waitFor({ timeout: 10_000 })
    expect(tripwire.pageErrors).toEqual([])
  })
})
