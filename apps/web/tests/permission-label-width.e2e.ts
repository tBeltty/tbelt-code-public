/** The composer's permission name in every shipped language, at three widths of the composer row. */
import type { Browser } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, expect, it, onTestFinished } from 'vitest'
import { launchWebScaffold, watchConsole, type WebScaffold } from './scaffold.ts'
import { saveFailureShot, startWithSessionPanelHidden } from './support.ts'

let scaffold: WebScaffold
let browser: Browser

beforeAll(async () => {
  scaffold = await launchWebScaffold({})
  await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd, 'Permission label workspace')
  browser = await chromium.launch()
})

afterAll(async () => {
  try { await browser?.close() } finally { await scaffold?.close() }
})

it.each([
  { locale: 'en-US', name: 'Workspace Write' },
  { locale: 'es-ES', name: 'Escritura en el espacio de trabajo' },
  { locale: 'fr-FR', name: 'Écriture dans l’espace de travail' },
  { locale: 'el-GR', name: 'Εγγραφή στον χώρο εργασίας' },
])('shows the whole permission name while the row has room, and never covers the next control ($locale)', async ({ locale, name }) => {
  const page = await browser.newPage({ viewport: { width: 1680, height: 900 }, locale })
  onTestFinished(() => page.close())
  const tripwire = watchConsole(page)
  await startWithSessionPanelHidden(page)
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  const label = page.locator('[class*="triggerLabel"]').filter({ hasText: name })
  const measure = () => label.evaluate((element) => {
    const trigger = element.closest('button')!.getBoundingClientRect()
    // The composer row is the size container the chip's width rules query.
    let row = element.parentElement
    while (row !== null && getComputedStyle(row).containerType !== 'inline-size') row = row.parentElement
    if (row === null) throw new Error('the permission control is not in the composer row')
    const others = [...row.querySelectorAll('button')].filter(button => !button.contains(element)).map(button => button.getBoundingClientRect())
    return {
      hiddenText: element.scrollWidth - element.clientWidth,
      overlaps: others.some(box => box.width > 0
        && box.left < trigger.right && box.right > trigger.left
        && box.top < trigger.bottom && box.bottom > trigger.top),
      modelCollapsed: row.hasAttribute('data-model-compact'),
      row: Math.round(row.clientWidth),
    }
  })
  await label.waitFor({ timeout: 30_000 })
  for (const { width, below, whole } of [
    { width: 1680, below: 1000, whole: true },
    // The sidebar is hidden at these widths, whatever state the previous page left it in.
    { width: 582, below: 560, whole: true },
    { width: 520, below: 500, whole: false },
  ]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => (await measure()).row).toBeLessThan(below)
    await saveFailureShot(page, `web-e2e-permission-label-${locale}-${String(width)}`)
    expect(await measure()).toMatchObject({ overlaps: false, ...whole ? { hiddenText: 0, modelCollapsed: false } : {} })
  }
  expect(tripwire.pageErrors).toEqual([])
  expect(tripwire.warnings).toEqual([])
})
