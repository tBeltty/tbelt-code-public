// Web e2e scenario: the configuration pages on the Plugins page — the official
// pages a deployment's exposed host-plane namespaces produce, one field edited
// through the real wire down to `$DSH_HOME/cordis.patch.yml`, the override badge
// and reset that layering produces, and a community bundle's row configuration
// registered by its own browser half. Zero model calls: everything is client
// state plus the settings document and the profile on a blank frame, so there
// is no fixture and a stray stream would fail loud on the open llm seam.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Browser, Locator, Page } from 'playwright'
import { chromium } from 'playwright'
import { DESKTOP_ONLY_BUNDLES, HIDDEN_BUNDLES } from '@deepseek-ai/dsh-official-bundles'
import { afterAll, beforeAll, describe, expect, it, onTestFailed, onTestFinished } from 'vitest'
import { join } from 'node:path'
import {
  assertFixtureInventory, captureStableAria, compareOrRefreshGolden,
  launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { EN_BROWSER_LOCALE, openSettings, saveFailureShot } from './support.ts'

const cuaSupported = process.platform === 'darwin' || process.platform === 'win32'
const SNAPSHOT_DIR = fileURLToPath(new URL('./expected/plugin-config', import.meta.url))
const OFFICIAL_EXPECTED = join(SNAPSHOT_DIR, cuaSupported ? 'official-with-cua.expected.md' : 'official.expected.md')
const ROW_EXPECTED = join(SNAPSHOT_DIR, 'row.expected.md')
const BUNDLE_EXPECTED = join(SNAPSHOT_DIR, 'bundle.expected.md')
const FIXTURE_PLUGINS = fileURLToPath(new URL('./fixtures/plugins', import.meta.url))
const MODE = webSnapshotMode()
const UNUSED_KEY_ENV = 'DSH_PLUGIN_CONFIG_E2E_UNUSED_KEY'

describe('web e2e: plugin configuration pages', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    // The live-client fixture is a bundle with a browser half; switched on
    // below, that half registers its row's configuration into the page.
    // Legacy Messages search names an unset credential so the goldens show the
    // unconfigured key whatever keys the host environment carries.
    scaffold = await launchWebScaffold({
      extraOverlayPath: fileURLToPath(new URL('./pin-browse-picker.overlay.yml', import.meta.url)),
      deepSeekSearch: { apiKeyEnv: UNUSED_KEY_ENV },
      profile: { packages: [{ dir: join(FIXTURE_PLUGINS, 'fixture-live-client') }] },
    })
    browser = await chromium.launch()
    // English browser: the pages assert the copy the client derives from it, as the rest of the settings surface does.
    page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, locale: EN_BROWSER_LOCALE })
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  /**
   * Show the Plugins page's cards. The scenarios share one page so the
   * settings document accumulates across them, so this closes any settings
   * dialog a previous scenario left open and leaves whatever page it opened.
   */
  async function openPlugins(): Promise<Locator> {
    if (await page.getByRole('dialog', { name: 'Settings' }).count() > 0) {
      await page.keyboard.press('Escape')
      await expect.poll(() => page.getByRole('dialog', { name: 'Settings' }).count(), { timeout: 5_000 }).toBe(0)
    }
    await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
    const panel = page.locator('[data-plugin-panel]')
    await panel.waitFor({ timeout: 10_000 })
    while (await panel.getByRole('button', { name: /^Back/ }).count() > 0) {
      await panel.getByRole('button', { name: /^Back/ }).first().click()
    }
    await panel.locator('[data-mine-group="builtin"]').getByRole('heading', { name: 'Built-in', exact: true }).waitFor({ timeout: 20_000 })
    return panel
  }

  /** Open one official plugin's page from its sidebar row and wait for its form. */
  async function openPage(panel: Locator, title: string): Promise<void> {
    await panel.getByRole('button', { name: title, exact: true }).click()
    await panel.locator('[data-plugin-config]').waitFor({ timeout: 10_000 })
  }

  /** The settings document as the Host has written it so far. */
  async function settingsDocument(): Promise<string> {
    return readFile(join(scaffold.harnessHome, 'profiles', 'scaffold', 'cordis.patch.yml'), 'utf8').catch(() => '')
  }

  it('keeps configuration pages first and expands the full experimental plugin list in place', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-cards'))
    const panel = await openPlugins()

    // Every page the shipped web composition exposes: the shell executor, the
    // agent loop, subagent selection, and the DeepSeek search provider.
    await panel.getByRole('button', { name: 'Web search', exact: true }).waitFor({ timeout: 20_000 })
    const basic = panel.locator('[data-mine-group="builtin"]')
    expect(await basic.locator('[data-plugin-item]').count()).toBe(cuaSupported ? 5 : 4)
    expect(await basic.locator('[data-plugin-item]').evaluateAll(rows => rows.map(row => row.getAttribute('data-plugin-item'))))
      .toEqual(['subagent', 'web-search', 'agent-loop', 'shell', ...cuaSupported ? ['ui-cua'] : []])
    for (const title of ['Subagent', 'Web search', 'Agent loop', 'Terminal']) {
      expect(await basic.getByRole('button', { name: title, exact: true }).count()).toBe(1)
    }
    expect(await panel.getByLabel('Command timeout (ms)').count()).toBe(0)

    const extensions = panel.locator('[data-mine-group="experimental"]')
    const expand = extensions.locator('button[aria-expanded]')
    expect(await extensions.getByRole('heading', { name: 'Experimental', exact: true }).count()).toBe(1)
    expect(await expand.getAttribute('aria-expanded')).toBe('false')
    expect(await expand.textContent()).toMatch(/^Show \d+ more$/)
    expect(await extensions.locator('[data-plugin-package]').first().isVisible()).toBe(true)
    await expand.focus()
    await page.keyboard.press('Enter')
    expect(await expand.getAttribute('aria-expanded')).toBe('true')
    expect(await expand.textContent()).toBe('Show less')
    // The expanded experimental group omits desktop-only bundles in Web and shipped bundles whose own rows do not run
    // (the rule is `listedInPlugins` in dsh-plugin-manager), while keeping installed and built-in groups visible.
    const bundles = await scaffold.ctx.pluginManager.listBundles()
    expect(await extensions.locator('[data-plugin-package]').count())
      .toBe(bundles.filter(bundle => !HIDDEN_BUNDLES.has(bundle.name)
        && !DESKTOP_ONLY_BUNDLES.has(bundle.name)
        && bundle.name !== '@deepseek-ai/dsh-experimental-liveshare'
        && bundle.official && (bundle.listedByDefault !== false || bundle.enabled || bundle.installed)).length)
    expect(await basic.count()).toBe(1)
    await panel.getByRole('button', { name: 'Developer tools', exact: true }).click()
    await panel.locator('[data-plugin-detail="@deepseek-ai/dsh-experimental-inspector-profile"]').waitFor()
    await expand.focus()
    await page.keyboard.press('Space')
    expect(await expand.getAttribute('aria-expanded')).toBe('false')
    expect(await extensions.locator('[data-plugin-package]').first().isVisible()).toBe(true)
    await expand.click()
    expect(await expand.getAttribute('aria-expanded')).toBe('true')
    await page.reload({ waitUntil: 'load' })
    await openPlugins()
    expect(await extensions.locator('[data-plugin-package]').first().isVisible()).toBe(true)
    expect(await expand.getAttribute('aria-expanded')).toBe('false')

    const snapshot = await captureStableAria(page, '[data-plugin-panel]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(OFFICIAL_EXPECTED, snapshot, MODE)
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('switches search and fetch to the Search and Fetch APIs together and preserves each API’s endpoint', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-search-api-settings'))
    const panel = await openPlugins()
    await openPage(panel, '网页搜索')
    const toggle = panel.getByRole('switch', { name: '启用新版 Web 搜索 API', exact: true })
    const endpoint = panel.locator('#plugin-config-web-search-endpoint')
    const maxUses = panel.getByLabel('单次请求最多搜索次数', { exact: true })
    const save = panel.getByRole('button', { name: '保存', exact: true })
    expect(await toggle.getAttribute('aria-checked')).toBe('false')
    expect(await panel.getByRole('link', { name: '网页搜索与抓取指南', exact: true }).getAttribute('href'))
      .toBe('https://api-docs.deepseek.com/zh-cn/guides/search')
    expect(await panel.getByLabel('Messages API 基础地址', { exact: true }).count()).toBe(1)
    expect(await maxUses.inputValue()).toBe('5')
    expect(await endpoint.inputValue()).toBe('')
    expect(await save.isDisabled()).toBe(true)
    await endpoint.fill('https://messages.test/anthropic/v1')
    await save.click()
    await expect.poll(() => save.isDisabled()).toBe(true)
    await toggle.focus()
    await page.keyboard.press('Space')
    expect(await panel.getByLabel('Search / Fetch API 基础地址', { exact: true }).count()).toBe(1)
    expect(await endpoint.inputValue()).toBe('https://api.deepseek.com/v1/tools')
    expect(await maxUses.count()).toBe(0)
    const count = panel.getByLabel('每次搜索结果数', { exact: true })
    expect(await count.inputValue()).toBe('10')
    await count.fill('51')
    await panel.getByText('请填 1–50 的整数；留空表示使用默认值。', { exact: true }).waitFor()
    expect(await save.isDisabled()).toBe(true)
    expect(await toggle.isDisabled()).toBe(true)
    await count.fill('10')
    expect(await settingsDocument()).not.toContain('searchProvider: deepseek-search-api')
    await endpoint.fill('https://search-api.test/api/v1/tools')
    await save.click()
    await expect.poll(() => save.isDisabled()).toBe(true)
    await expect.poll(settingsDocument).toContain('searchProvider: deepseek-search-api')
    await expect.poll(settingsDocument).toContain('fetchProvider: deepseek-fetch-api')
    await expect.poll(settingsDocument).toContain('baseURL: https://search-api.test/api/v1/tools')
    await page.reload({ waitUntil: 'load' })
    await page.waitForSelector('[class*="frame"]', { timeout: 30_000 })
    await openPlugins()
    await openPage(panel, '网页搜索')
    expect(await toggle.getAttribute('aria-checked')).toBe('true')
    expect(await endpoint.inputValue()).toBe('https://search-api.test/api/v1/tools')
    const snapshot = await captureStableAria(page, '[data-plugin-item-detail="web-search"]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(join(SNAPSHOT_DIR, 'web-search.expected.md'), snapshot, MODE)
    await panel.getByRole('button', { name: 'Reset to default', exact: true }).click()
    expect(await endpoint.inputValue()).toBe('https://api.deepseek.com/v1/tools')
    await save.click()
    await expect.poll(() => save.isDisabled()).toBe(true)
    await expect.poll(settingsDocument).not.toContain('https://search-api.test/api/v1/tools')
    await toggle.click()
    expect(await endpoint.inputValue()).toBe('https://messages.test/anthropic/v1')
    await save.click()
    await expect.poll(() => save.isDisabled()).toBe(true)
    await expect.poll(settingsDocument).not.toContain('searchProvider: deepseek-search-api')
    await expect.poll(settingsDocument).not.toContain('fetchProvider: deepseek-fetch-api')
    expect(await settingsDocument()).toContain('baseURL: https://messages.test/anthropic/v1')
    expect(tripwire.pageErrors).toEqual([])
  })

  it('saves subagent limits and resets them to the deployment defaults', async () => {
    const panel = await openPlugins()
    await openPage(panel, 'Subagents')
    const depth = panel.getByLabel('Maximum recursion depth', { exact: true })
    const capacity = panel.getByLabel('Subagent parallelism limit', { exact: true })
    for (const width of [1920, 1440, 390]) {
      await page.setViewportSize({ width, height: 1000 })
      const detail = panel.locator('[data-plugin-item-detail="subagent"]')
      if (!await detail.isVisible()) await openPage(panel, 'Subagent')
      const geometry = await detail.evaluate((element) => {
        const content = element.getBoundingClientRect()
        const pane = element.closest('[class*="detailPane"]')!.getBoundingClientRect()
        const form = element.querySelector('[data-plugin-config]')!.getBoundingClientRect()
        return {
          width: content.width, center: (content.left + content.right - pane.left - pane.right) / 2,
          formWidth: form.width, formInset: form.left - content.left,
        }
      })
      expect(geometry.width).toBeLessThanOrEqual(960)
      expect(Math.abs(geometry.center)).toBeLessThanOrEqual(0.5)
      expect(geometry.formWidth).toBe(geometry.width)
      expect(geometry.formInset).toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
    }
    await page.setViewportSize({ width: 1680, height: 1000 })
    expect(await depth.inputValue()).toBe('1')
    expect(await capacity.inputValue()).toBe('8')
    await depth.fill('2')
    await capacity.fill('12')
    await panel.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(() => panel.getByRole('button', { name: 'Save', exact: true }).isDisabled()).toBe(true)
    await expect.poll(settingsDocument).toContain('maxActiveSubagents: 12')
    await expect.poll(settingsDocument).toContain('maxDepth: 2')
    await openPlugins()
    await openPage(panel, 'Subagents')
    const snapshot = await captureStableAria(page, '[data-plugin-item-detail="subagent"]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(join(SNAPSHOT_DIR, 'subagent.expected.md'), snapshot, MODE)
    const controlHeight = await depth.evaluate(element => element.getBoundingClientRect().height)
    await depth.fill('1.5')
    expect(await depth.evaluate(element => element.getBoundingClientRect().height)).toBe(controlHeight)
    expect(await panel.getByRole('button', { name: 'Save', exact: true }).isDisabled()).toBe(true)
    await depth.fill('2')
    await panel.getByRole('button', { name: 'Reset to default', exact: true }).first().click()
    await panel.getByRole('button', { name: 'Reset to default', exact: true }).first().click()
    await panel.getByRole('button', { name: 'Save', exact: true }).click()
    await expect.poll(() => panel.getByRole('button', { name: 'Save', exact: true }).isDisabled()).toBe(true)
    await openPlugins()
    await openPage(panel, 'Subagents')
    expect(await depth.inputValue()).toBe('1')
    expect(await capacity.inputValue()).toBe('8')
  })

  it('opens field explanations with the keyboard and retains unsaved edits', async () => {
    const panel = await openPlugins()
    await openPage(panel, 'Subagents')
    const depth = panel.getByLabel('Maximum recursion depth', { exact: true })
    await depth.fill('2')
    const depthHelp = panel.getByRole('button', { name: 'About maximum recursion depth', exact: true })
    expect(await panel.getByRole('region', { name: 'About maximum recursion depth', exact: true }).count()).toBe(0)
    await depthHelp.press('Enter')
    const depthRules = panel.getByRole('region', { name: 'About maximum recursion depth', exact: true })
    await depthRules.waitFor()
    expect(await depthRules.getByText('Limits how many levels of Subagents an Agent can create.', { exact: true }).count()).toBe(1)
    const depthTable = depthRules.getByRole('table', { name: 'About maximum recursion depth', exact: true })
    expect(await depthTable.getByRole('row', { name: '0 Disable Subagents', exact: true }).count()).toBe(1)
    expect(await depthTable.getByRole('row', { name: '1 Only the main Agent can create Subagents', exact: true }).count()).toBe(1)
    expect(await depthRules.getByText('If a tool defines its own maximum recursion depth, that setting takes precedence.', { exact: true }).count()).toBe(1)
    await depthHelp.press('Enter')
    expect(await depthRules.count()).toBe(0)
    expect(await depth.inputValue()).toBe('2')
    await panel.getByRole('button', { name: 'About the Subagent parallelism limit', exact: true }).click()
    const capacityRules = panel.getByRole('region', { name: 'About the Subagent parallelism limit', exact: true })
    expect(await capacityRules.getByText('Total live Subagents under the same main Agent, across all recursion levels. The main Agent is excluded. New start requests are rejected when the limit is reached.', { exact: true }).count()).toBe(1)
    await openPage(panel, 'Terminal')
    await openPage(panel, 'Subagent')
    expect(await depth.inputValue()).toBe('1')
  })

  it('saves limits and the model allowlist together from the shared card', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-subagent-model-selection'))
    const panel = await openPlugins()
    await openPage(panel, 'Subagents')
    const toggle = panel.getByRole('switch', { name: 'Allow agents to choose models for Subagents' })

    await panel.getByLabel('Maximum recursion depth', { exact: true }).fill('2')
    await toggle.click()
    const models = panel.getByRole('group', { name: 'Models agents may choose' })
    await models.waitFor({ timeout: 10_000 })
    const firstModel = models.getByRole('checkbox').first()
    await firstModel.check()
    const save = panel.getByRole('button', { name: 'Save', exact: true })
    await save.click()

    // The Save label returns only after both namespace controllers settle.
    await expect.poll(() => save.isDisabled(), { timeout: 10_000 }).toBe(true)
    const saved = await settingsDocument()
    expect(saved).toContain('id: subagent-model-selection-settings')
    expect(saved).toContain('maxDepth: 2')
    expect(saved).toContain('enabled: true')
    expect(saved).toContain('defaultModel:')
    expect(saved).toContain('allowedModels:')
    expect(saved).toContain('provider:')
    expect(saved).toContain('model:')
    await expect.poll(() => toggle.getAttribute('aria-checked'), { timeout: 5_000 }).toBe('true')

    await toggle.click()
    await save.click()
    await expect.poll(async () => (await settingsDocument()).includes('enabled: false'), { timeout: 10_000 })
      .toBe(true)
    await expect.poll(() => toggle.getAttribute('aria-checked'), { timeout: 5_000 }).toBe('false')
    await openPlugins()
    await openPage(panel, '子智能体')
    await panel.getByRole('button', { name: /^子智能体默认模型 DeepSeek-V4-Flash · / }).waitFor()
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('stages an edit and writes it only when saved', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-write'))
    const panel = await openPlugins()
    await openPage(panel, 'Terminal')
    const entry = [...scaffold.ctx.loader.entries()].find(row => row.options.id === 'bash-sandbox')!
    const fiber = entry.fiber

    const timeout = panel.getByLabel('Command timeout (ms)')
    await timeout.waitFor({ timeout: 10_000 })
    // The composed default this deployment ships, before any user layer.
    expect(await timeout.inputValue()).toBe('60000')
    await timeout.fill('12000')
    await timeout.blur()

    // Nothing crosses the wire until the user saves: leaving the control is
    // not a decision to store the value.
    expect(await settingsDocument()).not.toContain('timeoutMs')
    const save = panel.getByRole('button', { name: 'Save', exact: true })
    await expect.poll(() => save.isEnabled(), { timeout: 5_000 }).toBe(true)
    await save.click()

    await expect.poll(async () => (await settingsDocument()).includes('timeoutMs: 12000'), { timeout: 10_000 })
      .toBe(true)
    expect(scaffold.ctx.shell.resolve({ command: 'true' }).timeoutMs).toBe(12000)
    expect(entry.fiber === fiber).toBe(true)
    // Presence in the user layer is what the badge reports, and the reset is
    // offered only for a field that has one.
    await expect.poll(() => panel.getByText('Overridden').count(), { timeout: 5_000 }).toBe(1)
    expect(await panel.getByRole('button', { name: 'Reset to default' }).count()).toBe(1)
    // A settled form offers no save to repeat.
    await expect.poll(() => save.isDisabled(), { timeout: 5_000 }).toBe(true)
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('drops a staged edit when the page is left, without touching the document', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-leave'))
    const panel = await openPlugins()
    await openPage(panel, 'Terminal')
    const timeout = panel.getByLabel('Command timeout (ms)')
    await timeout.waitFor({ timeout: 10_000 })

    await timeout.fill('7000')
    await openPage(panel, 'Subagent')
    await openPage(panel, 'Terminal')

    await expect.poll(() => panel.getByLabel('Command timeout (ms)').inputValue(), { timeout: 5_000 }).toBe('12000')
    expect(await settingsDocument()).toContain('timeoutMs: 12000')
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('refuses to save a draft that is not a number', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-invalid'))
    const panel = await openPlugins()
    await openPage(panel, 'Terminal')
    const timeout = panel.getByLabel('Command timeout (ms)')
    await timeout.waitFor({ timeout: 10_000 })

    await timeout.fill('soon')

    const save = panel.getByRole('button', { name: 'Save', exact: true })
    await expect.poll(() => save.isDisabled(), { timeout: 5_000 }).toBe(true)
    expect(await panel.getByText('Enter a number, or leave blank to use the default.').count()).toBe(1)
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('clears the field back to the composed default on reset', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-reset'))
    const panel = await openPlugins()
    await openPage(panel, '子智能体')
    await openPage(panel, 'Terminal')
    const timeout = panel.getByLabel('Command timeout (ms)')
    await timeout.waitFor({ timeout: 10_000 })
    expect(await timeout.inputValue()).toBe('12000')

    // The reset stages the composed default; the document still carries the
    // override until the save lands.
    await panel.getByRole('button', { name: 'Reset to default' }).click()
    await expect.poll(() => timeout.inputValue(), { timeout: 5_000 }).toBe('60000')
    expect(await settingsDocument()).toContain('timeoutMs: 12000')

    await panel.getByRole('button', { name: 'Save', exact: true }).click()

    await expect.poll(async () => (await settingsDocument()).includes('timeoutMs'), { timeout: 10_000 })
      .toBe(false)
    expect(await timeout.inputValue()).toBe('60000')
    expect(await panel.getByText('Overridden').count()).toBe(0)
    expect(tripwire.pageErrors).toEqual([])
  }, 60_000)

  it('renders a community bundle\'s row configuration, registered by its browser half, on the row\'s page', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-row'))
    const panel = await openPlugins()

    // Off, the bundle's browser half is not loaded and the row has no configuration to open.
    await panel.getByRole('button', { name: '@fixture/live-client', exact: true }).click()
    const row = panel.locator('[data-plugin-row]', { hasText: 'fixture-live-client' })
    await row.waitFor({ timeout: 10_000 })
    expect(await panel.getByRole('button', { name: 'Configure @fixture/live-client' }).count()).toBe(0)

    // Off, the bundle's page carries no contribution either: the browser half
    // that would make them is not loaded.
    const bundlePage = panel.locator('[data-plugin-detail="@fixture/live-client"]')
    expect(await bundlePage.locator('[data-live-action]').count()).toBe(0)

    // Switched on, the Host recomposes and the browser half mounts without a
    // reload; its registration puts the configure control on the row, and
    // its detail contributions on the bundle's page: the action before the
    // page's own switch, the badge beside the title, the section after the rows.
    const toggle = bundlePage.getByRole('switch', { name: 'Enable @fixture/live-client' })
    await toggle.click()
    const configure = panel.getByRole('button', { name: 'Configure @fixture/live-client' })
    await configure.waitFor({ timeout: 30_000 })
    await bundlePage.locator('[data-live-section="bundle"]').waitFor({ timeout: 10_000 })
    // The page's own view of the row follows the Host's change event, which
    // can land after the browser half mounted; the golden holds the settled page.
    await row.getByText('Running', { exact: true }).waitFor({ timeout: 10_000 })
    expect(await bundlePage.getByRole('button', { name: '夹具操作' }).count()).toBe(1)
    expect(await bundlePage.locator('[data-live-badge="bundle"]').textContent()).toBe('夹具标签')
    expect(await bundlePage.getByRole('region', { name: '夹具区块' }).getByText('来自夹具的区块内容').count()).toBe(1)
    const bundleSnapshot = await captureStableAria(page, '[data-plugin-detail="@fixture/live-client"]', scaffold.workspaceCwd, {
      replacements: [[FIXTURE_PLUGINS, '{{fixtures}}']],
    })
    await compareOrRefreshGolden(BUNDLE_EXPECTED, bundleSnapshot, MODE)
    await configure.click()

    const rowPage = panel.locator('[data-plugin-row-detail="@fixture/live-client#fixture-live-client"]')
    await rowPage.waitFor({ timeout: 10_000 })
    expect(await rowPage.getByRole('heading', { level: 3 }).textContent()).toBe('@fixture/live-client')
    expect(await rowPage.getByText('示例配置项', { exact: true }).count()).toBe(1)
    // The same entries render for the row's page, told it is about the row.
    expect(await rowPage.locator('[data-live-action="row"]').count()).toBe(1)
    expect(await rowPage.locator('[data-live-badge="row"]').count()).toBe(1)
    expect(await rowPage.locator('[data-live-section="row"]').count()).toBe(1)
    const form = rowPage.getByRole('form', { name: '动态插件配置' })
    await form.getByLabel('问候语').fill('你好')
    await form.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.liveSaves), { timeout: 5_000 }).toBe('1')

    const snapshot = await captureStableAria(page, '[data-plugin-row-detail]', scaffold.workspaceCwd)
    await compareOrRefreshGolden(ROW_EXPECTED, snapshot, MODE)
    await rowPage.getByRole('button', { name: 'Back to @fixture/live-client' }).click()
    await bundlePage.waitFor({ timeout: 10_000 })

    // An official plugin's page is another subject; the fixture's entries render nothing for it.
    await openPage(panel, 'Terminal')
    const itemPage = panel.locator('[data-plugin-item-detail]')
    expect(await itemPage.locator('[data-live-action], [data-live-badge], [data-live-section]').count()).toBe(0)
    expect(tripwire.pageErrors).toEqual([])
  }, 90_000)

  it.skipIf(MODE === 'record')('keeps the fixture inventory closed', async () => {
    expect(tripwire.warnings).toEqual([])
    await assertFixtureInventory(SNAPSHOT_DIR, [
      'bundle.expected.md', 'official.expected.md', 'official-with-cua.expected.md', 'row.expected.md', 'subagent.expected.md', 'web-search.expected.md',
    ])
  })
})

describe('web e2e: a community plugin settings page', () => {
  it('shows a settings.section entry in Settings and on its bundle row', async () => {
    const scaffold = await launchWebScaffold({
      profile: { packages: [{ dir: join(FIXTURE_PLUGINS, 'fixture-settings-section') }] },
    })
    onTestFinished(() => scaffold.close())
    const browser = await chromium.launch()
    onTestFinished(() => browser.close())
    const page = await browser.newPage({ viewport: { width: 1680, height: 1000 }, locale: EN_BROWSER_LOCALE })
    const console = watchConsole(page)
    onTestFailed(() => saveFailureShot(page, 'web-e2e-plugin-config-settings-section'))
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
    const panel = page.locator('[data-plugin-panel]')
    await panel.getByRole('button', { name: '@fixture/settings-section', exact: true }).click({ timeout: 20_000 })
    const row = panel.locator('[data-plugin-row]', { hasText: 'fixture-settings-section' })
    await row.waitFor({ timeout: 10_000 })
    const configure = panel.getByRole('button', { name: 'Configure @fixture/settings-section' })
    expect(await configure.count()).toBe(0)

    // Switched on, the browser half mounts and its settings page claims the row.
    await panel.locator('[data-plugin-detail="@fixture/settings-section"]').getByRole('switch', { name: 'Enable @fixture/settings-section' }).click()
    await configure.waitFor({ timeout: 30_000 })
    await configure.click()
    const rowPage = panel.locator('[data-plugin-row-detail="@fixture/settings-section#fixture-settings-section"]')
    await rowPage.waitFor({ timeout: 10_000 })
    await rowPage.getByRole('region', { name: 'Fixture settings', exact: true })
      .getByText('Settings content from the fixture', { exact: true }).waitFor({ timeout: 10_000 })

    // Settings keeps the same page in its navigation.
    await openSettings(page)
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
    await dialog.getByRole('navigation').getByRole('button', { name: 'Fixture settings', exact: true }).click()
    await dialog.getByRole('region', { name: 'Fixture settings', exact: true })
      .getByText('Settings content from the fixture', { exact: true }).waitFor({ timeout: 10_000 })
    await page.keyboard.press('Escape')
    await expect.poll(() => dialog.count(), { timeout: 5_000 }).toBe(0)
    expect(console.pageErrors).toEqual([])
    expect(console.warnings).toEqual([])
  }, 90_000)
})
