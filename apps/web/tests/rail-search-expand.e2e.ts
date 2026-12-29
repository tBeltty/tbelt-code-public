// Web e2e scenario: the control strip's search button while the sidebar is
// closed. The click opens the sidebar and mounts WorkspaceBrowser's
// outside-click dismissal listener during its own React dispatch; the same
// click then keeps bubbling to document with the strip's button as its target,
// which is outside searchRoot. The package-level jsdom test cannot replay that
// continuation (fireEvent does not re-bubble through listeners mounted
// mid-dispatch), so the guard that keeps the field open is pinned here, in the
// assembled application under a real browser click.
//
// Zero model calls: collapsing the sidebar and expanding the search are pure
// client layout gestures; the scenario needs no session content at all.
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { launchWebScaffold, watchConsole, type WebScaffold } from './scaffold.ts'
import { newEnglishPage, saveFailureShot } from './support.ts'

/** WorkspaceBrowser's focus delay after the sidebar opens (EXPAND_SLIDE_MS) plus flush headroom. */
const FOCUS_SETTLE_MS = 600

describe('web e2e: strip search click survives its own document-level bubble', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('opens the sidebar and its search field, focused, from one click in the strip', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-rail-search-expand'))
    const strip = page.locator('[data-session-search]')
    const field = page.locator('[data-sidebar-workspace-header] button[aria-label="Search sessions"]')
    await page.getByRole('button', { name: 'Collapse sidebar', exact: true }).click()
    await page.locator('[data-sidebar-collapsed]').waitFor()

    // The one real click under test: it must open the sidebar AND leave the
    // search expanded after its own bubble reaches document.
    await strip.click()
    await expect.poll(async () => field.getAttribute('aria-expanded'), { timeout: 10_000 }).toBe('true')
    const input = page.getByPlaceholder('Search session names')
    await expect.poll(
      async () => input.evaluate(el => document.activeElement === el),
      { timeout: FOCUS_SETTLE_MS + 10_000 },
    ).toBe(true)

    // A second click with the sidebar open keeps the field open and focused.
    await strip.click()
    expect(await field.getAttribute('aria-expanded')).toBe('true')
    expect(await input.evaluate(el => document.activeElement === el)).toBe(true)

    // The guard ends with the gesture: a genuine outside click on an empty
    // query dismisses the expanded search as before.
    await page.getByRole('button', { name: 'New session' }).first().click()
    await expect.poll(async () => field.getAttribute('aria-expanded'), { timeout: 10_000 }).toBe('false')
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)
})
