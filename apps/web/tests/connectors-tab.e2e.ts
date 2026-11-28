/**
 * The Connectors tab lists the official connectors, opens and switches an installed one, and installs a missing one in
 * the page's dialog.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { expect, it, onTestFinished } from 'vitest'
import { captureStableAria, compareOrRefreshGolden, launchWebScaffold, webSnapshotMode, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, EN_BROWSER_LOCALE } from './support.ts'

const BUNDLE = '@deepseek-ai/dsh-client-ui-connectors'
const NOTION = '@deepseek-ai/dsh-notion'
const LINEAR = '@deepseek-ai/dsh-linear'
const EXPECTED = fileURLToPath(new URL('./expected/connectors-tab/connectors-tab.expected.md', import.meta.url))

/**
 * A stand-in connector bundle: its patch inserts its own row, an empty plugin. The workspace's connector package of the
 * same name resolves first as the bundle layer and inserts the same row, which imports this entry.
 */
const connectorFiles = (name: string, id: string, version: string) => ({
  'package.json': JSON.stringify({ name, version, type: 'module', main: 'index.js', dsh: { bundle: { patch: './cordis.patch.yml' } } }),
  'cordis.patch.yml': `- insert:\n    - id: ${id}\n      name: '${name}'\n`,
  'index.js': 'export function apply() {}\n',
})

it('lists the official connectors, opens and switches an installed one, and installs a missing one at the running tBelt Code version', async () => {
  const root = await mkdtemp(join(tmpdir(), 'connectors-tab-web-'))
  const owned: { scaffold?: WebScaffold; browser?: Browser } = {}
  onTestFinished(async () => {
    try { await owned.browser?.close() } finally {
      try { await owned.scaffold?.close() } finally { await rm(root, { recursive: true, force: true }) }
    }
  })
  const { version } = JSON.parse(await readFile(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string }
  const notionDir = join(root, 'notion')
  await mkdir(notionDir)
  for (const [file, text] of Object.entries(connectorFiles(NOTION, 'notion', '1.0.0'))) await writeFile(join(notionDir, file), text)
  const overlay = join(root, 'cordis.patch.yml')
  await writeFile(overlay, `- id: plugin-manager\n  config: ${JSON.stringify({ pnpmCommand: process.execPath })}\n`)
  const scaffold = owned.scaffold = await launchWebScaffold({
    profile: { packages: [{ dir: notionDir, enabled: true }], bundles: [BUNDLE] }, extraOverlayPath: overlay,
  })
  // Node stands in for pnpm and runs the profile directory's file named after the subcommand: `config` names the
  // registry, `view` answers with the Linear bundle at the asked version, and `add` records its arguments and installs it.
  const profile = join(scaffold.harnessHome, 'profiles', 'scaffold')
  const linear = connectorFiles(LINEAR, 'linear', version)
  await writeFile(join(profile, 'config'), 'console.log("https://registry.npmjs.org/")\n')
  await writeFile(join(profile, 'view'), `console.log(${JSON.stringify(linear['package.json'])})\n`)
  await writeFile(join(profile, 'add'), `
    const fs = require('node:fs')
    fs.writeFileSync('.added', JSON.stringify(process.argv.slice(2)))
    fs.mkdirSync('node_modules/${LINEAR}', { recursive: true })
    for (const [file, text] of Object.entries(${JSON.stringify(linear)})) fs.writeFileSync('node_modules/${LINEAR}/' + file, text)
    const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'))
    fs.writeFileSync('package.json', JSON.stringify({ ...manifest, dependencies: { ...manifest.dependencies, '${LINEAR}': '${version}' } }))
  `)
  const browser = owned.browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: EN_BROWSER_LOCALE, reducedMotion: 'reduce' })
  await page.goto(scaffold.authenticatedUrl)
  await connectFreshWorkspace(page, scaffold.workspaceCwd)
  await page.getByRole('navigation', { name: 'Global panels' }).getByRole('button', { name: 'Plugins', exact: true }).click()
  const panel = page.locator('[data-plugin-panel]')
  const tab = panel.getByRole('tab', { name: 'Connectors', exact: true })
  await tab.waitFor()
  // An installed connector keeps its card on Installed.
  await panel.locator(`[data-plugin-package="${NOTION}"]`).waitFor()

  await tab.click()
  const notion = panel.locator('[data-connector="notion"]')
  await notion.getByRole('button', { name: 'Open Notion', exact: true }).waitFor()
  const notionSwitch = (checked: boolean) => notion.getByRole('switch', { name: 'Notion', exact: true, checked })
  await notionSwitch(true).waitFor()
  await compareOrRefreshGolden(EXPECTED, await captureStableAria(page, '[data-connectors]', scaffold.workspaceCwd), webSnapshotMode())
  // The switch changes the bundle and leaves the tab open; the row shows the state the Host answers after each change.
  await notionSwitch(true).click()
  await notionSwitch(false).waitFor()
  await notionSwitch(false).click()
  await notionSwitch(true).waitFor()
  expect(await panel.locator(`[data-plugin-detail="${NOTION}"]`).count()).toBe(0)
  // The row opens the page as an Installed card does: a click on its description reaches the name button.
  const description = (await notion.getByText('Use Notion pages, databases, and other authorized content in conversations.').boundingBox())!
  const rowBox = (await notion.boundingBox())!
  const position = { x: description.x - rowBox.x + description.width / 2, y: description.y - rowBox.y + description.height / 2 }
  await notion.click({ position })
  await panel.locator(`[data-plugin-detail="${NOTION}"]`).waitFor()
  await panel.getByRole('button', { name: 'Back to plugins', exact: true }).click()
  await notion.waitFor()

  // Install hands the page's dialog the connector at the running tBelt Code version; the dialog names it by the tab's title.
  const linearRow = panel.locator('[data-connector="linear"]')
  await linearRow.getByRole('button', { name: 'Install Linear', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const enableNow = dialog.getByRole('button', { name: 'Enable now', exact: true })
  await enableNow.waitFor({ timeout: 20_000 })
  await dialog.getByText('Linear', { exact: true }).waitFor()
  expect(JSON.parse(await readFile(join(profile, '.added'), 'utf8'))).toContain(`${LINEAR}@${version}`)
  await enableNow.click()
  await linearRow.getByRole('button', { name: 'Open Linear', exact: true }).waitFor()
  await linearRow.getByRole('switch', { name: 'Linear', exact: true, checked: true }).waitFor()

  // Switching the bundle off removes only the tab: the connectors stay installed and listed.
  await panel.getByRole('tab', { name: 'Installed', exact: true }).click()
  await panel.locator(`[data-plugin-package="${BUNDLE}"]`).getByRole('switch').click()
  await tab.waitFor({ state: 'detached' })
  expect(await panel.locator(`[data-plugin-package="${NOTION}"]`).count()).toBe(1)
  expect(await panel.locator(`[data-plugin-package="${LINEAR}"]`).count()).toBe(1)
})
