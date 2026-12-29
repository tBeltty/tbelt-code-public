// A trusted remote browser uses the same Host settings service as loopback:
// model configuration and appearance persist in the Host profile patch across
// reloads and independent browser contexts.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Browser, Locator, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  acknowledgeReloadConnectionLoss, launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { EN_BROWSER_LOCALE, openSettings } from './support.ts'

const MODE = webSnapshotMode()

/**
 * Open Settings on its Models view.
 * @param page - the loaded page.
 * @returns the open settings dialog.
 */
async function openModels(page: Page): Promise<Locator> {
  await page.waitForSelector('#root', { timeout: 30_000 })
  await openSettings(page)
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('button', { name: 'Models', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add model provider', exact: true }).waitFor({ timeout: 15_000 })
  return dialog
}

describe.skipIf(MODE === 'record')('web e2e: trusted remote host preferences', () => {
  let scaffold: WebScaffold
  let browser: Browser

  beforeAll(async () => {
    scaffold = await launchWebScaffold({ remoteAuthority: 'remote.localhost' })
    browser = await chromium.launch()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('persists model configuration and appearance across reloads and browser contexts', async () => {
    const settingsPath = join(scaffold.harnessHome, 'profiles', 'scaffold', 'cordis.patch.yml')
    const theme = (page: Page) => page.locator('body').getAttribute('data-ds-dark-theme')
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: EN_BROWSER_LOCALE })
    const tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    const dialog = await openModels(page)

    await dialog.getByRole('button', { name: 'Add model provider', exact: true }).click()
    await dialog.getByLabel('Provider', { exact: true }).selectOption('minimax-cn')
    await dialog.getByRole('button', { name: 'Set up without an API key', exact: true }).click()
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click()
    await dialog.getByText('Saved minimax-cn.', { exact: true }).waitFor({ timeout: 15_000 })
    await expect.poll(() => readFile(settingsPath, 'utf8'), { timeout: 10_000 }).toContain('minimax-cn: {}')

    // The app starts dark, so the stored choice is the one that differs from it.
    await dialog.getByRole('button', { name: 'Appearance', exact: true }).click()
    await expect.poll(() => theme(page)).toBe('')
    await dialog.getByRole('button', { name: 'Light', exact: true }).click()
    await expect.poll(() => theme(page)).toBeNull()
    await expect.poll(() => readFile(settingsPath, 'utf8'), { timeout: 10_000 }).toContain('preference: light')

    const warnings = tripwire.warnings.length
    await page.reload({ waitUntil: 'load' })
    acknowledgeReloadConnectionLoss(tripwire, warnings)
    await (await openModels(page)).getByRole('button', { name: 'Edit minimax-cn', exact: true }).waitFor({ timeout: 15_000 })
    await expect.poll(() => theme(page), { timeout: 15_000 }).toBeNull()
    expect(tripwire.warnings).toEqual([])
    expect(tripwire.pageErrors).toEqual([])

    const context = await browser.newContext({
      viewport: { width: 1440, height: 960 }, locale: EN_BROWSER_LOCALE, colorScheme: 'dark',
    })
    try {
      const freshPage = await context.newPage()
      const freshTripwire = watchConsole(freshPage)
      await freshPage.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
      await (await openModels(freshPage)).getByRole('button', { name: 'Edit minimax-cn', exact: true }).waitFor({ timeout: 15_000 })
      await expect.poll(() => theme(freshPage), { timeout: 15_000 }).toBeNull()
      expect(freshTripwire.warnings).toEqual([])
      expect(freshTripwire.pageErrors).toEqual([])
    } finally {
      await context.close()
    }
  }, 180_000)
})
