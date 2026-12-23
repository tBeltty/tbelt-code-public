/** The sidebar section title in every shipped language at the default and the narrowest sidebar width. */
import type { Browser } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, expect, it, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole, type WebScaffold } from './scaffold.ts'
import { saveFailureShot, startWithSessionPanelHidden } from './support.ts'

const DEFAULT_SIDEBAR = 280
const NARROWEST_SIDEBAR = 264
const WIDTHS_KEY = 'dsh.layout.widths'

let scaffold: WebScaffold
let browser: Browser

beforeAll(async () => {
  scaffold = await launchWebScaffold({})
  await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd, 'Section title workspace')
  browser = await chromium.launch()
})

afterAll(async () => {
  try { await browser?.close() } finally { await scaffold?.close() }
})

it.each([
  { locale: 'en-US', title: 'Workspaces' },
  { locale: 'es-ES', title: 'Espacios de trabajo' },
  { locale: 'fr-FR', title: 'Espaces de travail' },
  { locale: 'el-GR', title: 'Χώροι εργασίας' },
])('shows the whole section title beside its controls ($locale)', async ({ locale, title }) => {
  const page = await browser.newPage({ viewport: { width: 1680, height: 800 }, locale })
  onTestFinished(() => page.close())
  const tripwire = watchConsole(page)
  await startWithSessionPanelHidden(page)
  const header = page.locator('[data-sidebar-workspace-header]')
  const measure = () => header.evaluate((element) => {
    const label = element.querySelector<HTMLElement>('[class*="sectionLabel"]')
    if (label === null) throw new Error('the section title is not in the header')
    const text = document.createRange()
    text.selectNodeContents(label)
    return {
      sidebar: Math.round(element.closest('[class*="sidebarCol"]')!.getBoundingClientRect().width),
      title: label.textContent,
      hiddenText: Math.max(0, Math.ceil(text.getBoundingClientRect().width - label.getBoundingClientRect().width - 0.5)),
      textOverflow: getComputedStyle(label).textOverflow,
      buttons: [...element.querySelectorAll('button')].map(button => button.getBoundingClientRect().width),
      overlaps: label.getBoundingClientRect().right > element.querySelector('button')!.getBoundingClientRect().left,
    }
  })
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  for (const width of [DEFAULT_SIDEBAR, NARROWEST_SIDEBAR]) {
    if (width !== DEFAULT_SIDEBAR) {
      await page.evaluate(([key, sidebar]) => { localStorage.setItem(key, JSON.stringify({ sidebar })) }, [WIDTHS_KEY, width] as const)
      await page.reload({ waitUntil: 'load' })
    }
    await header.getByText(title, { exact: true }).waitFor({ timeout: 30_000 })
    await saveFailureShot(page, `web-e2e-sidebar-section-title-${locale}-${String(width)}`)
    expect(await measure()).toEqual({
      sidebar: width, title, hiddenText: 0, textOverflow: 'ellipsis', buttons: [28, 28, 28], overlaps: false,
    })
  }
  expect(tripwire.pageErrors).toEqual([])
  expect(tripwire.warnings).toEqual([])
})
