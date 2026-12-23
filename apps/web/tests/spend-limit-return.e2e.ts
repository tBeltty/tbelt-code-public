/**
 * A message a spending limit stops returns to the composer with its file and
 * leaves the queue: raising the limit and reloading the page send nothing, and
 * the message is still in the composer. With the Session open in two pages it
 * returns only to the page that sent it. No model call takes place.
 */
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, watchConsole, webSnapshotMode } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage, saveFailureShot } from './support.ts'

/** Header-only log: it mounts the model catalog and records no call. */
const CATALOG = fileURLToPath(new URL('./fixtures/model-badge/session.v4.jsonl', import.meta.url))
const PROMPT = 'Summarize the attached notes'
const FILE_NAME = 'notes.txt'

function composer(page: Page) {
  return page.locator('[data-composer-input][contenteditable="true"]').first()
}

it.skipIf(webSnapshotMode() === 'record')('returns a message the monthly limit stops and never sends it alone', async () => {
  const scaffold = await launchWebScaffold({ replayFixture: CATALOG, replayProvidersOnly: true })
  onTestFinished(() => scaffold.close())
  const events: SessionEvent[] = []
  scaffold.ctx.on('session/event', (_session, event: SessionEvent) => { events.push(event) })
  await scaffold.ctx.settings.update('spend-budget', { monthlyLimitUsd: 0 })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await newEnglishPage(browser)
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-spend-limit-return'))
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await connectFreshWorkspace(page, scaffold.workspaceCwd)

  const input = composer(page)
  const file = page.getByRole('group', { name: 'Pending attachments' }).getByTitle(FILE_NAME)
  const expectReturned = async (): Promise<void> => {
    await expect.poll(() => input.textContent(), { timeout: 20_000 }).toBe(PROMPT)
    await file.waitFor({ timeout: 20_000 })
    expect(await page.locator('[data-queue-dock]').getByText(PROMPT, { exact: true }).count()).toBe(0)
  }

  await page.locator('input[type="file"]').setInputFiles([{ name: FILE_NAME, mimeType: 'text/plain', buffer: Buffer.from('one\ntwo\n') }])
  await file.waitFor({ timeout: 10_000 })
  await input.fill(PROMPT)
  const send = page.getByRole('button', { name: 'Send message' })
  await expect.poll(() => send.isEnabled(), { timeout: 15_000 }).toBe(true)
  const settled = scaffold.whenTurnSettled()
  await send.click()
  await settled
  await page.getByText(/This month reached its spend limit/).first().waitFor({ timeout: 15_000 })
  await expectReturned()

  await scaffold.ctx.settings.mutate('spend-budget', [{ op: 'unset', path: ['monthlyLimitUsd'] }])
  await page.reload({ waitUntil: 'load' })
  await expectReturned()
  await expect.poll(() => send.isEnabled(), { timeout: 15_000 }).toBe(true)
  expect(events.filter(event => event.type === 'turn/start')).toHaveLength(1)
  expect(events.filter(event => event.type === 'user/message' && event.data.source.kind === 'user')).toEqual([])
  expect(tripwire.pageErrors).toEqual([])
}, 120_000)

it.skipIf(webSnapshotMode() === 'record')('returns a message only to the page that sent it, and to a later page once that one is closed', async () => {
  const scaffold = await launchWebScaffold({ replayFixture: CATALOG, replayProvidersOnly: true })
  onTestFinished(() => scaffold.close())
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const sender = await newEnglishPage(browser)
  onTestFailed(() => saveFailureShot(sender, 'web-e2e-spend-limit-return-sender'))
  await sender.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await connectFreshWorkspace(sender, scaffold.workspaceCwd)
  const refusal = (page: Page) => page.getByText(/This month reached its spend limit/)
  const send = async (text: string): Promise<void> => {
    await composer(sender).fill(text)
    const settled = scaffold.whenTurnSettled()
    await sender.getByRole('button', { name: 'Send message' }).click()
    await settled
  }
  /** Open the Session in a browser that shares no storage with the others. */
  const openSession = async (): Promise<Page> => {
    const page = await newEnglishPage(browser)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.getByText('Untitled', { exact: true }).first().click()
    await refusal(page).first().waitFor({ timeout: 20_000 })
    return page
  }

  await scaffold.ctx.settings.update('spend-budget', { monthlyLimitUsd: 0 })
  await send('first try')
  await refusal(sender).first().waitFor({ timeout: 15_000 })
  await expect.poll(() => composer(sender).textContent(), { timeout: 20_000 }).toBe('first try')

  const other = await openSession()
  onTestFailed(() => saveFailureShot(other, 'web-e2e-spend-limit-return-other'))
  await send(PROMPT)
  await expect.poll(() => refusal(other).count(), { timeout: 20_000 }).toBe(2)
  await expect.poll(() => composer(sender).textContent(), { timeout: 20_000 }).toBe(PROMPT)
  expect(await composer(other).textContent()).toBe('')

  await sender.context().close()
  const later = await openSession()
  await expect.poll(() => composer(later).textContent(), { timeout: 20_000 }).toBe(PROMPT)
  expect(await composer(other).textContent()).toBe('')
}, 120_000)
