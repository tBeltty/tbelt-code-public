/** The home's message box rests where the conversation docks it, so the first message moves nothing. */
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'
import { launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage, saveFailureShot, writeComposerDraft } from './support.ts'

const FIXTURE = fileURLToPath(new URL('../../../snapshots/web/fresh-round-trip/session.v3.jsonl', import.meta.url))
const PROMPT = 'Use the bash tool to run exactly: echo WEB_E2E_OK. Then reply with the single word DONE and stop.'

/** Read the message box's bounds, in CSS pixels. */
async function cardBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.locator('[data-composer-card]').boundingBox()
  if (box === null) throw new Error('the message box is not rendered')
  return box
}

describe.skipIf(webSnapshotMode() === 'record')('web e2e: home message box', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({ replayFixture: FIXTURE })
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl)
    await connectFreshWorkspace(page, scaffold.workspaceCwd, 'home-composer')
  }, 120_000)

  afterAll(async () => {
    try { await browser?.close() } finally { await scaffold?.close() }
  })

  it('stands below the greeting inside an outer box that holds the workspace control', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-home-composer'))
    for (const width of [1680, 560]) {
      await page.setViewportSize({ width, height: 900 })
      const measure = () => page.evaluate(() => {
        const rect = (element: Element) => element.getBoundingClientRect()
        const scroll = document.querySelector('[data-conversation-scroll]')!
        const card = rect(document.querySelector('[data-composer-card]')!)
        const workspace = document.querySelector('button[aria-label="Choose workspace"]')!
        const frame = rect(workspace.parentElement!.parentElement!)
        const mark = rect(document.querySelector('[data-phase="hero"] svg[width="140"]')!)
        return {
          sides: [card.left - frame.left, frame.right - card.right, frame.bottom - card.bottom],
          ground: rect(scroll).bottom - card.bottom,
          mark: [mark.width, mark.height],
          greetingAbove: mark.bottom < frame.top,
          workspaceAbove: rect(workspace).bottom <= card.top,
          overflows: scroll.scrollHeight > scroll.clientHeight || scroll.scrollWidth > scroll.clientWidth,
        }
      })
      await expect.poll(measure, { message: `${String(width)}px`, timeout: 10_000 }).toEqual({
        sides: [6, 6, 6], ground: 30, mark: [140, 140], greetingAbove: true, workspaceAbove: true, overflows: false,
      })
    }
    await page.setViewportSize({ width: 1680, height: 900 })
  })

  it('keeps its element, focus, size and position when the first message leaves the home', async () => {
    onTestFailed(() => saveFailureShot(page, 'web-e2e-home-composer-first-message'))
    const input = page.locator('[data-composer-input]')
    const before = await cardBox(page)
    const element = await input.elementHandle()
    await writeComposerDraft(page, input, PROMPT)
    const settled = scaffold.whenTurnSettled()
    await page.keyboard.press('Enter')
    await page.locator('[data-phase="active"]').waitFor()
    expect(await input.evaluate((node, previous) => node === previous, element)).toBe(true)
    expect(await input.evaluate(node => node === document.activeElement)).toBe(true)
    await settled
    await expect.poll(() => cardBox(page), { timeout: 10_000 }).toEqual(before)
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  })
})
