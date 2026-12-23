// First-run onboarding in Web and Desktop shells must not open a credential dialog or write credentials.
import { credentialKeyId, credentialKeyScope } from '@deepseek-ai/dsh-credentials'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import {
  acknowledgeReloadConnectionLoss, assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { openSettings, EN_BROWSER_LOCALE, saveFailureShot } from './support.ts'

const SNAPSHOT_DIR = fileURLToPath(new URL('./expected/onboarding-native', import.meta.url))
const MODE = webSnapshotMode()

describe.skipIf(MODE === 'record').each([false, true])('web e2e: native credential onboarding (desktop marker: %s)', (desktop) => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({
      deepSeekMissingCredential: true,
      ...desktop ? {} : { extraOverlayPath: fileURLToPath(new URL('./fixtures/onboarding-native/cordis.patch.yml', import.meta.url)) },
    })
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: EN_BROWSER_LOCALE })
    // The shared menu golden uses the Linux shortcut profile on every test host.
    await page.addInitScript(() => { Object.defineProperty(navigator, 'platform', { value: 'Linux x86_64' }) })
    if (desktop) await page.addInitScript(() => { Object.defineProperty(globalThis, 'dshDesktop', { value: { protocolVersion: 1 } }) })
    tripwire = watchConsole(page)
  })

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('offers the provider dialog and Models settings without a credential dialog or credential write', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-onboarding-native'))
    const credentialWrites: string[] = []
    scaffold.ctx.on('credentials/reference-updated', (ref) => { credentialWrites.push(ref) })
    scaffold.ctx.on('credentials/record-updated', (key) => {
      // Signing in and recognizing this browser update Token's device journal.
      if (credentialKeyScope(key) === 'host-authentication-token' && credentialKeyId(key).startsWith('device-credentials-')) return
      credentialWrites.push(key)
    })
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })

    for (const reload of [false, true]) {
      if (reload) {
        const warningsBefore = tripwire.warnings.length
        await page.reload({ waitUntil: 'load' })
        acknowledgeReloadConnectionLoss(tripwire, warningsBefore)
      }
      // tBelt Code is model-agnostic: until a usable provider exists, every shell
      // opens the same first-run provider dialog, and dismissing it writes nothing.
      const firstRun = page.getByRole('dialog', { name: 'Do you already have an account or key?', exact: true })
      await firstRun.waitFor()
      await firstRun.getByRole('button', { name: 'Configure later', exact: true }).click()
      await firstRun.waitFor({ state: 'detached' })
      await page.getByRole('button', { name: 'Settings', exact: true }).waitFor()
      expect(await page.getByRole('dialog', { name: 'Get started' }).count()).toBe(0)
      await openSettings(page)
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      await settings.getByRole('button', { name: 'Models', exact: true }).click()
      await settings.getByLabel('API key', { exact: true }).waitFor()
      expect(await page.getByRole('dialog', { name: 'Add an API key to get started' }).count()).toBe(0)
      expect(credentialWrites).toEqual([])
      const aria = await captureStableAria(page, '[role="dialog"]', scaffold.workspaceCwd)
      await compareOrRefreshGolden(join(SNAPSHOT_DIR, desktop ? 'models-desktop.expected.md' : 'models.expected.md'), aria, MODE)
      await page.keyboard.press('Escape')
    }
    expect(tripwire.warnings).toEqual([])
    expect(tripwire.pageErrors).toEqual([])
    await assertFixtureInventory(SNAPSHOT_DIR, ['models.expected.md'])
  })
})
