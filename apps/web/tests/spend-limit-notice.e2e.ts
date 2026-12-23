/**
 * The notice of a turn a spending limit stopped lifts that limit from the
 * chat: with the keyboard, for the monthly limit; and in a narrow window, for
 * the Session's. The returned message stays in the composer and is never sent,
 * and an earlier notice offers no controls. No model call takes place.
 */
import { fileURLToPath } from 'node:url'
import { chromium, type Locator, type Page } from 'playwright'
import { expect, it, onTestFailed, onTestFinished } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { SESSION_FORMAT_VERSION, type SessionEvent, type SessionId } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, seedSession, watchConsole, webSnapshotMode } from './scaffold.ts'
import {
  connectFreshWorkspace, newEnglishPage, saveFailureShot, startWithComposerPresetNoticeDismissed, startWithSessionPanelHidden,
} from './support.ts'

/** Header-only log: it mounts the model catalog and records no call. */
const CATALOG = fileURLToPath(new URL('./fixtures/model-badge/session.v4.jsonl', import.meta.url))
const PROMPT = 'Resume las notas de la reunión'

type SpendBudget = Context['spendBudget']

const composer = (page: Page): Locator => page.locator('[data-composer-input][contenteditable="true"]').first()

/** Report spend that no model call produced; limits stay those the service stores. */
function reportSpend(ledger: SpendBudget, sessionUsd: number, monthUsd: number): void {
  const prototype = Object.getPrototypeOf(ledger) as SpendBudget
  const summary = Object.getOwnPropertyDescriptor(prototype, 'summary')!
  const read = summary.value as (this: SpendBudget, session: SessionId) => ReturnType<SpendBudget['summary']>
  Object.defineProperty(prototype, 'summary', {
    ...summary,
    value(this: SpendBudget, session: SessionId) {
      const stored = read.call(this, session)
      return { ...stored, session: { ...stored.session, spentUsd: sessionUsd }, monthly: { ...stored.monthly, spentUsd: monthUsd } }
    },
  })
  onTestFinished(() => { Object.defineProperty(prototype, 'summary', summary) })
}

/** A closed Session whose only turn answered and ran a command before the given limits stopped it. */
function stoppedAfterWork(spendLimits: readonly { scope: 'session' | 'month'; spentUsd: number; limitUsd: number }[]): string {
  const turn = 1
  const step = 1
  const bash = JSON.stringify({ command: 'ls notes', description: 'List the notes' })
  return [
    { type: 'session', version: SESSION_FORMAT_VERSION, id: '{{sessionId}}', createdAt: 0, cwd: '{{cwd}}', isSeeded: false, delegationDepth: 0 },
    { type: 'turn/start', data: { turn } },
    { type: 'step/start', data: { turn, step } },
    {
      type: 'user/message', surfaceOp: 'append',
      data: { content: [{ type: 'text', text: PROMPT }], source: { kind: 'user' }, role: 'user', id: '{{message:1}}' },
    },
    {
      type: 'assistant/message', surfaceOp: 'append',
      data: {
        turn, step, stream: [],
        message: {
          role: 'assistant', id: '{{message:2}}', source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-v4-flash' },
          content: [
            { type: 'text', text: 'Voy a leer las notas.' }, { type: 'tool-call', id: 'call_1', name: 'bash', arguments: bash },
          ],
        },
      },
    },
    { type: 'tool/call', data: { turn, step, callId: 'call_1', name: 'bash', arguments: bash } },
    {
      type: 'tool/result', surfaceOp: 'append', sourceEventSeqs: [4],
      data: {
        turn, step, meta: { cwd: '{{cwd}}' },
        message: {
          role: 'tool', source: { kind: 'tool', callId: 'call_1' }, toolCallId: 'call_1',
          content: [{ type: 'text', text: 'reunion.md\n' }], isError: false, id: '{{message:3}}',
        },
      },
    },
    { type: 'step/end', data: { turn, step } },
    {
      type: 'turn/end',
      data: { turn, reason: { kind: 'error', error: { code: 'SPEND_LIMIT', message: 'Spend limit reached.', spendLimits } } },
    },
  ].map(line => JSON.stringify(line)).join('\n')
}

it.skipIf(webSnapshotMode() === 'record')('raises or removes the reached limit from the notice and sends nothing', async () => {
  const scaffold = await launchWebScaffold({ replayFixture: CATALOG, replayProvidersOnly: true })
  onTestFinished(() => scaffold.close())
  const ledger = scaffold.ctx.spendBudget
  reportSpend(ledger, 5.02, 12.4)
  const turns: SessionId[] = []
  scaffold.ctx.on('session/event', (session, event: SessionEvent) => { if (event.type === 'turn/start') turns.push(session.id) })
  await scaffold.ctx.settings.update('spend-budget', { monthlyLimitUsd: 10 })
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())

  const first = await newEnglishPage(browser)
  await first.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await connectFreshWorkspace(first, scaffold.workspaceCwd)
  await composer(first).fill(PROMPT)
  const refused = scaffold.whenTurnSettled()
  await first.getByRole('button', { name: 'Send message' }).click()
  await refused
  await first.getByText(/This month: /).waitFor({ timeout: 15_000 })
  await first.context().close()
  const session = turns[0]!

  const page = await (await browser.newContext({ viewport: { width: 1180, height: 720 }, locale: 'es-ES', timezoneId: 'America/Bogota' })).newPage()
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-spend-limit-notice'))
  await startWithSessionPanelHidden(page)
  await startWithComposerPresetNoticeDismissed(page)
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await page.getByText('Sin título', { exact: true }).first().click()
  await expect.poll(() => composer(page).textContent(), { timeout: 20_000 }).toBe(PROMPT)

  // The row alone states the limit; no turn heading, failure wording, code, or UTC month appears.
  await page.getByText('Este mes: $12,40 de $10,00.')
    .filter({ hasText: /Se reinicia el .+ de .+ a las 7:00\sp\.\sm\.$/ }).waitFor({ timeout: 15_000 })
  expect(await page.getByText('Límite de gasto alcanzado').count()).toBe(1)
  expect(await page.locator('[data-turn-process]').count()).toBe(0)
  expect(await page.getByText(/Falló|falló|SPEND_LIMIT|UTC/).count()).toBe(0)

  // The monthly limit, with the keyboard alone.
  const monthField = page.getByRole('textbox', { name: /^Nuevo límite mensual, para todas las sesiones/ })
  await expect.poll(() => monthField.inputValue(), { timeout: 15_000 }).toBe('20,00')
  await monthField.focus()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('12,40')
  await page.keyboard.press('Enter')
  await page.getByRole('alert').getByText('Escribe $12,41 o más. Este mes ya se gastaron $12,40.').waitFor()
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type('15')
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Subir límite mensual')
  await page.keyboard.press('Enter')
  const raised = page.getByText('Límite mensual actual: $15,00. Envía tu mensaje cuando quieras.')
  await raised.waitFor({ timeout: 15_000 })
  await expect.poll(() => raised.evaluate(element => element === document.activeElement)).toBe(true)
  // The outcome is text, not a control, so the focus paints nothing around it.
  expect(await raised.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none')
  await page.keyboard.press('Enter')
  expect(ledger.summary(session).monthly.limitUsd).toBe(15)
  expect(await composer(page).textContent()).toBe(PROMPT)
  expect(await page.locator('[data-spend-limit-form]').count()).toBe(0)

  // A limit set elsewhere reaches the figure under the text box without a turn.
  await ledger.setSessionLimit(session, 5)
  await expect.poll(() => page.locator('[data-composer-spend]').textContent(), { timeout: 15_000 }).toBe('$5,02 de $5,00')
  expect(turns).toHaveLength(1)

  // The Session's limit, in a narrow window; the earlier notice stays without controls.
  await page.setViewportSize({ width: 360, height: 740 })
  const again = scaffold.whenTurnSettled()
  await composer(page).focus()
  await page.keyboard.press('Enter')
  await again
  const form = page.locator('[data-spend-limit-form]')
  await page.getByRole('textbox', { name: /^Nuevo límite de esta sesión/ }).waitFor({ timeout: 15_000 })
  expect(await form.count()).toBe(1)
  await expect.poll(() => composer(page).textContent(), { timeout: 20_000 }).toBe(PROMPT)
  for (const control of await form.locator('input, button').all()) {
    const box = await control.boundingBox()
    expect(box, 'control box').not.toBeNull()
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(360)
  }
  await page.getByRole('button', { name: 'Quitar límite', exact: true }).click()
  await page.getByText('Esta sesión ya no tiene límite de gasto. Envía tu mensaje cuando quieras.').waitFor({ timeout: 15_000 })
  expect(ledger.summary(session).session.limitUsd).toBeUndefined()

  // `/budget` stores its limit through the same service; the notice offers the controls again, then retires them.
  await ledger.setSessionLimit(session, 4)
  await form.waitFor({ timeout: 15_000 })
  await ledger.setSessionLimit(session, 8)
  await page.getByText(/^Límite actual de esta sesión: \$8,00\./).waitFor({ timeout: 15_000 })
  expect(await form.count()).toBe(0)

  expect(await composer(page).textContent()).toBe(PROMPT)
  expect(turns).toHaveLength(2)
  expect(tripwire.pageErrors).toEqual([])
}, 120_000)

it.skipIf(webSnapshotMode() === 'record')('keeps the other exhausted limit and invites to send only once neither stops the session', async () => {
  const scaffold = await launchWebScaffold({ replayFixture: CATALOG, replayProvidersOnly: true })
  onTestFinished(() => scaffold.close())
  const ledger = scaffold.ctx.spendBudget
  reportSpend(ledger, 5.02, 12.4)
  await scaffold.ctx.settings.update('spend-budget', { monthlyLimitUsd: 10 })
  const session = await seedSession(scaffold, stoppedAfterWork([
    { scope: 'session', spentUsd: 5.02, limitUsd: 5 }, { scope: 'month', spentUsd: 12.4, limitUsd: 10 },
  ]), 'spend-limits-both')
  await ledger.setSessionLimit(session, 5)
  const browser = await chromium.launch()
  onTestFinished(() => browser.close())
  const page = await (await browser.newContext({ viewport: { width: 1180, height: 720 }, locale: 'es-ES', timezoneId: 'America/Bogota' })).newPage()
  const tripwire = watchConsole(page)
  onTestFailed(() => saveFailureShot(page, 'web-e2e-spend-limit-both'))
  await startWithSessionPanelHidden(page)
  await startWithComposerPresetNoticeDismissed(page)
  await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
  await page.locator('[role="treeitem"]').first().click()
  await page.locator('[role="treeitem"]').nth(1).click()

  await page.locator('[data-turn-process]').getByText('Detenido por el límite', { exact: true }).waitFor({ timeout: 20_000 })
  const form = page.locator('[data-spend-limit-form]')
  const invitation = page.getByText(/Envía tu mensaje cuando quieras/)
  await expect.poll(() => form.count(), { timeout: 15_000 }).toBe(2)

  // Lifting the Session's limit leaves the month's, which still refuses a message.
  await page.getByRole('button', { name: 'Subir límite', exact: true }).click()
  await page.getByText('Límite actual de esta sesión: $10,00.', { exact: true }).waitFor({ timeout: 15_000 })
  expect(await form.count()).toBe(1)
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value)).toBe('20,00')
  expect(await invitation.count()).toBe(0)
  const refused = scaffold.whenTurnSettled()
  await composer(page).fill(PROMPT)
  await page.keyboard.press('Enter')
  await refused
  await expect.poll(() => composer(page).textContent(), { timeout: 20_000 }).toBe(PROMPT)
  await page.getByRole('button', { name: 'Quitar límite mensual', exact: true }).waitFor({ timeout: 15_000 })
  expect(await form.count()).toBe(1)
  expect(await invitation.count()).toBe(0)

  // The Session's limit is reached again after that turn: the notice offers it too.
  await ledger.setSessionLimit(session, 5)
  await expect.poll(() => form.count(), { timeout: 15_000 }).toBe(2)
  await page.getByRole('button', { name: 'Quitar límite mensual', exact: true }).click()
  await page.getByText('Ya no hay límite de gasto mensual.', { exact: true }).waitFor({ timeout: 15_000 })
  expect(await invitation.count()).toBe(0)
  await page.getByRole('button', { name: 'Quitar límite', exact: true }).click()
  await invitation.waitFor({ timeout: 15_000 })
  expect(await form.count()).toBe(0)
  expect(ledger.summary(session)).toMatchObject({ session: { spentUsd: 5.02 }, monthly: { spentUsd: 12.4 } })
  expect(ledger.summary(session).session.limitUsd).toBeUndefined()
  expect(ledger.summary(session).monthly.limitUsd).toBeUndefined()
  expect(await composer(page).textContent()).toBe(PROMPT)
  expect(tripwire.pageErrors).toEqual([])
}, 120_000)
