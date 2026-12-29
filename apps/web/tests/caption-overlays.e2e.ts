/** Browser geometry for settings, expanded plugin dialogs, and their menus under Windows caption markers. */
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { openSettings, EN_BROWSER_LOCALE } from './support.ts'

it('keeps settings and expanded plugin dialogs clear of the Windows caption across fullscreen transitions', async () => {
  const scaffold = await launchWebScaffold({
    profile: { packages: [] },
    extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
  })
  try {
    const browser = await chromium.launch()
    try {
      // Below 768px Settings fills the window under the caption; from there on it is a centered panel.
      const page = await browser.newPage({ viewport: { width: 640, height: 600 }, locale: EN_BROWSER_LOCALE })
      const console = watchConsole(page)
      await page.goto(scaffold.authenticatedUrl)
      await page.waitForSelector('[class*="frame"]')
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-windows-titlebar', '')
        document.documentElement.style.setProperty('--dsh-windows-titlebar-height', '40px')
      })
      await page.setViewportSize({ width: 521, height: 600 })
      await page.locator('[data-sidebar-drawer]').waitFor({ state: 'detached' })
      const reopenSidebar = page.locator('[data-shell-leading]').getByRole('button', { name: 'Open sidebar', exact: true })
      await openSettings(page, 'Appearance')
      const settings = page.getByRole('dialog', { name: 'Settings', exact: true })
      const settingsMask = settings.locator('..').locator(':scope > [aria-hidden="true"]')
      const permissionText = settings.getByText('Default session permission', { exact: true }).locator('..')
      const cubes = settings.getByRole('button', { name: /Light|Dark|System/ })
      await cubes.first().waitFor()
      const cubeBoxes = await cubes.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect()))
      expect(cubeBoxes.every(box => box.width > 0 && box.height > 0)).toBe(true)
      expect(Math.round(cubeBoxes[0]!.width)).toBe(Math.round(cubeBoxes[2]!.width))
      for (const fullscreen of [true, false]) {
        await page.evaluate(value => document.documentElement.toggleAttribute('data-fullscreen', value), fullscreen)
        const top = fullscreen ? 9 : 40
        await expect.poll(() => settings.boundingBox()).toEqual({ x: 9, y: top, width: 503, height: 591 - top })
        expect((await settingsMask.boundingBox())?.y).toBe(fullscreen ? 0 : 40)
      }
      await settings.getByRole('navigation').getByRole('button', { name: 'Settings', exact: true }).click()
      await settings.getByRole('navigation').getByRole('button', { name: 'Conversation', exact: true }).click()
      await page.setViewportSize({ width: 800, height: 600 })
      expect(await permissionText.evaluate(el => getComputedStyle(el).paddingRight)).toBe('48px')
      for (const fullscreen of [false, true, false]) {
        await page.evaluate(value => document.documentElement.toggleAttribute('data-fullscreen', value), fullscreen)
        const margin = fullscreen ? 52 : 60
        await expect.poll(async () => (await settings.boundingBox())?.y).toBe(margin)
        expect((await settings.boundingBox())?.height).toBe(600 - 2 * margin)
        expect((await settingsMask.boundingBox())?.y).toBe(fullscreen ? 0 : 40)
        expect((await settings.locator('..').boundingBox())?.height).toBe(600)
      }
      expect(await page.evaluate(() => document.elementFromPoint(300, 20)?.getAttribute('role'))).toBe('presentation')
      await page.mouse.click(300, 20)
      expect(await settings.isVisible()).toBe(true)
      await settings.getByRole('button', { name: 'Workspace Write', exact: true }).click()
      const menu = page.getByRole('menu')
      await menu.waitFor()
      const menuRect = await menu.boundingBox()
      expect(menuRect?.y).toBeGreaterThanOrEqual(60)
      expect(menuRect!.y + menuRect!.height).toBeLessThanOrEqual(588)
      await page.keyboard.press('Escape')
      await menu.waitFor({ state: 'hidden' })
      expect(await settings.isVisible()).toBe(true)
      await page.setViewportSize({ width: 521, height: 600 })
      await settings.getByRole('button', { name: 'Close', exact: true }).click()
      if (await page.locator('[data-sidebar-drawer][data-sidebar-collapsed]').count() > 0) await reopenSidebar.click()
      await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
      await page.locator('[data-plugin-panel]').getByRole('button', { name: 'Add plugin', exact: true }).click()
      const plugin = page.getByRole('dialog', { name: 'Add plugin', exact: true })
      await plugin.getByRole('button', { name: 'Install guide and examples', exact: true }).click()
      await expect.poll(() => plugin.locator('button[aria-expanded="true"]').count()).toBe(1)
      for (const fullscreen of [false, true, false]) {
        await page.evaluate(value => document.documentElement.toggleAttribute('data-fullscreen', value), fullscreen)
        const margin = fullscreen ? 24 : 60
        // The dialog is content-sized: it fills the available height only while its content needs it,
        // and otherwise stays centered inside the same clearances.
        await expect.poll(async () => {
          const box = await plugin.boundingBox()
          return box !== null && box.y >= margin && box.y + box.height <= 600 - margin
        }, { timeout: 5_000 }).toBe(true)
        expect((await plugin.locator('..').locator(':scope > [aria-hidden="true"]').boundingBox())?.y).toBe(fullscreen ? 0 : 40)
        expect(await plugin.getByRole('button', { name: 'Close', exact: true }).isVisible()).toBe(true)
        expect(await plugin.getByRole('button', { name: 'Install', exact: true }).isVisible()).toBe(true)
      }
      await plugin.getByRole('button', { name: /^Registry/ }).click()
      const registry = page.locator('[data-install-registry]')
      await registry.waitFor()
      const registryRect = await registry.boundingBox()
      expect(registryRect!.y).toBeGreaterThanOrEqual(60)
      expect(registryRect!.y + registryRect!.height).toBeLessThanOrEqual(588)
      await page.keyboard.press('Escape')
      await registry.waitFor({ state: 'hidden' })
      expect(await plugin.isVisible()).toBe(true)
      await page.keyboard.press('Escape')
      await plugin.waitFor({ state: 'hidden' })
      for (const platform of ['darwin', 'browser']) {
        await page.evaluate((value) => {
          document.documentElement.removeAttribute('data-windows-titlebar')
          document.documentElement.removeAttribute('data-fullscreen')
          if (value === 'darwin') document.documentElement.setAttribute('data-platform', value)
          else document.documentElement.removeAttribute('data-platform')
        }, platform)
        // Publish the synthetic platform change through the frame's size observer.
        await page.setViewportSize({ width: platform === 'darwin' ? 520 : 521, height: 600 })
        await page.locator('[data-sidebar-drawer]').waitFor()
        await openSettings(page, 'Conversation')
        await expect.poll(async () => (await settings.boundingBox())?.y).toBe(platform === 'darwin' ? 44 : 9)
        expect((await settingsMask.boundingBox())?.y).toBe(0)
        expect(await permissionText.evaluate(el => getComputedStyle(el).paddingRight)).toBe(platform === 'darwin' ? '48px' : '16px')
        await page.keyboard.press('Escape')
        await settings.waitFor({ state: 'hidden' })
      }
      expect(console.pageErrors).toEqual([])
      expect(console.warnings).toEqual([])
    } finally { await browser.close() }
  } finally { await scaffold.close() }
})
