// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ActionCardId } from '@deepseek-ai/dsh-action-cards/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { LocalizedText } from '@deepseek-ai/dsh-package-manifest'
import { FoldedText } from '@deepseek-ai/dsh-client-ui-action-cards/src/client/Card.tsx'
import type { ActionCardFields, ActionCardResult } from '@deepseek-ai/dsh-action-cards/types'
import type { RecommendationDetails } from '@deepseek-ai/dsh-plugin-recommendations/types'
import * as plugins from '@deepseek-ai/dsh-client-ui-plugin-manager/src/client/locales.ts'
import { PluginCardBody, type CatalogDetails, type PluginCardProps } from '../src/client/Card.tsx'
import { en, es, el, fr } from '../src/client/locales.ts'

afterEach(cleanup)
const cardId = brandString<ActionCardId>('call-plugin-1')
const ACTION = 'enable_official_plugin'
type Act = (verb: string, payload?: ActionCardFields) => Promise<ActionCardResult | undefined>
type Describe = PluginCardProps['describe']
const available: RecommendationDetails = {
  status: 'available', title: { en: 'Session search', es: 'Búsqueda de sesiones' }, description: { en: 'Search past conversations', es: 'Busca en conversaciones pasadas' }, enabled: false,
}
const proposal = { cardId, turn: 1, action: ACTION, title: 'Buscar sesiones antiguas', brief: 'Te ayuda a encontrar el plan comentado la semana pasada', details: { name: 'official-search' } }
/** An installed official connector that is on, whose account the user connects on its page. */
const connector: RecommendationDetails = {
  status: 'available', title: { en: 'Feishu', es: 'Feishu' }, description: { en: 'Use Feishu documents', es: 'Usa documentos de Feishu' }, enabled: true, connector: true,
}
/** An official connector the profile does not hold, with the text the Host copies from its package. */
const installable: RecommendationDetails = {
  status: 'installable', icon: 'data:image/svg+xml,%3Csvg/%3E', title: { en: 'Feishu', es: 'Feishu' },
  description: { en: 'Use Feishu documents, messages, and other authorized features in conversations.', es: 'Usa documentos, mensajes y otras funciones autorizadas de Feishu en las conversaciones.' },
}
const BUILDS = ['@larksuite/cli@1.0.97']

function catalog() {
  return createSnapshotStore<Readonly<Record<string, CatalogDetails>>>({})
}

function props(decision?: { phase: string; data?: ActionCardFields }, details: RecommendationDetails = available, store = catalog()) {
  const isConnector = details.status === 'installable' || (details.status === 'available' && details.connector)
  return {
    proposal: isConnector ? { ...proposal, details: { name: '@deepseek-ai/dsh-feishu' } } : proposal,
    reportFailure: vi.fn(), connected: vi.fn(() => true), subscribeReset: () => () => {},
    useConnectorPreview: vi.fn<PluginCardProps['useConnectorPreview']>(() => details.status === 'installable' ? undefined : vi.fn()),
    decision: decision === undefined ? undefined : { cardId, action: ACTION, ...decision },
    sessionId: brandString<SessionId>('session-1'), fallback: <p>frame fallback</p>,
    summary: <><strong>{proposal.title}</strong><FoldedText text={proposal.brief} expandLabel="Mostrar más" collapseLabel="Mostrar menos" /></>,
    Folded: FoldedText, act: vi.fn<Act>(async () => ({ status: 'settled', decision: { cardId, action: ACTION, phase: 'enabled' } })),
    catalog: store, describe: vi.fn<Describe>(async () => details), openDetails: vi.fn<(name: string) => void>(),
    resolveText: (text: LocalizedText) => typeof text === 'string' ? text : text.es ?? text.en,
    t: makeTranslate(es),
  } satisfies PluginCardProps
}

async function shown(value: PluginCardProps) {
  const view = render(<PluginCardBody {...value} />)
  await waitFor(() => { expect(value.describe).toHaveBeenCalledWith('session-1', cardId) })
  await act(async () => {})
  return view
}

/** Text a screen reader announces as the element's description. */
function description(element: HTMLElement) {
  return element.getAttribute('aria-describedby')?.split(' ').map(id => document.getElementById(id)?.textContent)
}

function buttonLabels() {
  return screen.getAllByRole('button').map(button => button.getAttribute('aria-label') ?? button.textContent)
}

it('keeps every dictionary aligned', () => {
  for (const dictionary of [en, el, fr]) expect(Object.keys(dictionary).sort()).toEqual(Object.keys(es).sort())
})

it('asks for install-script permission in the words the Plugins page uses in every language', () => {
  for (const [dictionary, page, separator] of [
    [en, plugins.en, ' '], [es, plugins.es, ' '], [el, plugins.el, ' '], [fr, plugins.fr, ' '],
  ] as const) {
    expect(dictionary['builds-blocked']).toBe(
      [page.installApprovalDescription, page.installApprovalConsequence, page.installApprovalCaution].join(separator))
    expect(dictionary.approveBuilds).toBe(page.installApproveAndRetry.replace(/\.$/, ''))
  }
})

it('shows decorative artwork inside the details target and falls back if the image fails', async () => {
  const icon = 'data:image/svg+xml,%3Csvg/%3E'
  await shown(props(undefined, { ...available, icon }))
  const details = screen.getByRole('button', { name: 'Ver detalles: Búsqueda de sesiones' })
  const image = within(details).getByAltText('')
  expect(image.getAttribute('src')).toBe(icon)
  expect(image.getAttribute('width')).toBe('30')
  expect(image.getAttribute('height')).toBe('30')
  fireEvent.error(image)
  expect(within(details).queryByAltText('')).toBeNull()
  expect(details.querySelector('svg')?.getAttribute('width')).toBe('30')
  expect(details.querySelector('svg')?.getAttribute('height')).toBe('30')
})

it('shows the catalog title and description as one details target with the official badge, and enables only on click', async () => {
  const value = props()
  await shown(value)
  expect(screen.queryByText('Complemento recomendado')).toBeNull()
  const details = screen.getByRole('button', { name: 'Ver detalles: Búsqueda de sesiones' })
  expect(within(details).getByText('Complemento oficial').getAttribute('data-tone')).toBe('info')
  expect(details.textContent).toBe('Búsqueda de sesionesComplemento oficialBusca en conversaciones pasadas')
  // The details label names the plugin; the catalog description stays readable as its description. The model's brief is not shown.
  expect(description(details)).toEqual(['Busca en conversaciones pasadas'])
  expect(screen.queryByText(proposal.brief)).toBeNull()
  expect(buttonLabels()).toEqual(['Ver detalles: Búsqueda de sesiones', 'Ahora no', 'Habilitar'])
  expect(value.act).not.toHaveBeenCalled()
  fireEvent.click(details)
  expect(value.openDetails).toHaveBeenCalledWith('official-search')
  fireEvent.click(screen.getByRole('button', { name: 'Habilitar' }))
  await waitFor(() => { expect(value.act).toHaveBeenCalledExactlyOnceWith('enable') })
})

it.each([
  ['dismiss', 'Ahora no', 'Habilitar'],
  ['enable', 'Habilitar', 'Ahora no'],
] as const)('marks only the clicked %s action as working and hides dismissal during enablement', async (verb, clicked, other) => {
  const value = props()
  const pending = Promise.withResolvers<ActionCardResult | undefined>()
  value.act = vi.fn<Act>(() => pending.promise)
  await shown(value)
  fireEvent.click(screen.getByRole('button', { name: clicked }))
  expect(value.act).toHaveBeenCalledWith(verb)
  expect(screen.getByRole('button', { name: 'Procesando…' }).hasAttribute('disabled')).toBe(true)
  if (verb === 'enable') expect(screen.queryByRole('button', { name: other })).toBeNull()
  else expect(screen.getByRole('button', { name: other }).hasAttribute('disabled')).toBe(true)
  await act(async () => { pending.resolve({ status: 'settled', decision: { cardId, action: ACTION, phase: 'dismissed' } }) })
  expect(screen.getByRole('button', { name: clicked }).hasAttribute('disabled')).toBe(false)
})

it.each([
  [{ phase: 'enabled', data: { application: 'restart-required' } }, es['restart-required']],
  [{ phase: 'already-enabled' }, undefined],
] as const)('shows the settled %j state without actions', async (decision, copy) => {
  await shown(props(decision))
  expect(screen.queryByRole('status')?.textContent).toBe(copy)
  expect(screen.queryByRole('button', { name: 'Habilitar' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Reintentar habilitación' })).toBeNull()
})

it('names no status for a phase it does not know, and offers no action', async () => {
  await shown(props({ phase: 'future-phase', data: { application: 42 } }))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Habilitar' })).toBeNull()
})

it.each([
  [{ phase: 'failed' }, undefined, undefined],
  [{ phase: 'failed', data: { errorCode: 'incompatible-version' } }, undefined, es['version-error']],
  [{ phase: 'failed', data: { errorCode: 'operation-error' } }, undefined, undefined],
  [{ phase: 'unconfirmed' }, es.unconfirmed, undefined],
] as const)('offers a retry after %j', async (decision, status, alert) => {
  const value = props(decision)
  await shown(value)
  expect(value.reportFailure).not.toHaveBeenCalled()
  expect(screen.queryByRole('status')?.textContent).toBe(status)
  expect(screen.queryByRole('alert')?.textContent).toBe(alert)
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar habilitación' }))
  await waitFor(() => { expect(value.act).toHaveBeenCalledWith('enable') })
})

it.each([
  ['operation-error', ['enableFailedToast']],
  ['incompatible-version', []],
] as const)('reports a retry result once unless it needs inline recovery (%s)', async (errorCode, messages) => {
  const value = props({ phase: 'failed' })
  value.act.mockResolvedValue({ status: 'settled', decision: { cardId, action: ACTION, phase: 'failed', data: { errorCode } } })
  await shown(value)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Reintentar habilitación' })) })
  expect(value.reportFailure.mock.calls.flat()).toEqual(messages)
})

it('omits the activation source and enable actions for an already selected plugin', async () => {
  await shown(props(undefined, { ...available, enabled: true }))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Habilitar' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Ahora no' })).toBeNull()
})

it.each([
  [{ status: 'refused', reason: 'unavailable' }, es.unavailable],
  [{ status: 'refused', reason: 'closing' }, es.closing],
  [{ status: 'refused', reason: 'unknown' }, es.unknown],
] as const)('offers only a lookup retry in place of Enable after the lookup answers %j', async (answer, message) => {
  const value = props()
  value.describe.mockResolvedValueOnce(answer)
  await shown(value)
  expect(screen.getByRole('alert').textContent).toBe(message)
  const details = screen.getByRole('button', { name: 'Ver detalles: Buscar sesiones antiguas' })
  expect(description(details)).toEqual([message])
  expect(screen.queryByRole('button', { name: 'Habilitar' })).toBeNull()
  expect(screen.queryByRole('button', { name: es.dismiss })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Intentar de nuevo' }))
  await waitFor(() => { expect(screen.getByRole('button', { name: 'Habilitar' }).hasAttribute('disabled')).toBe(false) })
  expect(value.describe).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).toBeNull()
  expect(value.act).not.toHaveBeenCalled()
})

it('keeps a previous enable action settled without claiming the plugin is still enabled', async () => {
  await shown(props({ phase: 'enabled' }, available))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.queryByText('Habilitado')).toBeNull()
  expect(buttonLabels()).toEqual(['Ver detalles: Búsqueda de sesiones'])
})

it('keeps a settled card without an enabled badge when the plugin leaves the catalog', async () => {
  await shown(props({ phase: 'enabled' }, { status: 'refused', reason: 'unavailable' }))
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: 'Ver detalles: Buscar sesiones antiguas' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Intentar de nuevo' })).toBeNull()
})

it('holds the description and action lines while the first catalog lookup is pending', async () => {
  const loading = props()
  const lookup = Promise.withResolvers<RecommendationDetails | undefined>()
  loading.describe = vi.fn<Describe>(() => lookup.promise)
  const { container } = render(<PluginCardBody {...loading} />)
  const body = container.querySelector('[aria-busy="true"]')
  expect(body).not.toBeNull()
  const details = screen.getByRole('button', { name: 'Ver detalles: Buscar sesiones antiguas' })
  expect(within(details).getByText('Buscar sesiones antiguas')).toBeTruthy()
  expect(description(details)).toBeUndefined()
  expect(details.querySelector('span[id] > span')?.textContent).toBe('')
  for (const name of [es.dismiss, es.enable]) expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true)
  await act(async () => { lookup.resolve(available) })
  expect(body!.hasAttribute('aria-busy')).toBe(false)
  expect(within(screen.getByRole('button', { name: 'Ver detalles: Búsqueda de sesiones' })).getByText('Busca en conversaciones pasadas')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Habilitar' }).hasAttribute('disabled')).toBe(false)
  expect(loading.catalog.getSnapshot()).toEqual({ 'official-search': available })
  cleanup()
  const left = props()
  const late = Promise.withResolvers<RecommendationDetails | undefined>()
  left.describe = vi.fn<Describe>(() => late.promise)
  render(<PluginCardBody {...left} />).unmount()
  await act(async () => { late.resolve(available) })
  expect(left.catalog.getSnapshot()).toEqual({})
  const failing = props()
  const rejected = Promise.withResolvers<RecommendationDetails | undefined>()
  failing.describe = vi.fn<Describe>(() => rejected.promise)
  render(<PluginCardBody {...failing} />).unmount()
  await act(async () => { rejected.reject(new Error('late')) })
})

it('renders a remembered plugin at once on a later card while refusals and lost replies still decide its actions', async () => {
  const shared = catalog()
  await shown(props(undefined, available, shared))
  cleanup()
  const revisit = props(undefined, available, shared)
  const lookup = Promise.withResolvers<RecommendationDetails | undefined>()
  revisit.describe = vi.fn<Describe>(() => lookup.promise)
  const { container } = render(<PluginCardBody {...revisit} />)
  expect(container.querySelector('[aria-busy]')).toBeNull()
  expect(within(screen.getByRole('button', { name: 'Ver detalles: Búsqueda de sesiones' })).getByText('Busca en conversaciones pasadas')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Habilitar' }).hasAttribute('disabled')).toBe(false)
  await act(async () => { lookup.resolve({ ...available, enabled: true }) })
  expect(screen.queryByRole('status')).toBeNull()
  cleanup()
  await shown(props(undefined, { status: 'refused', reason: 'unavailable' }, shared))
  expect(screen.getByRole('alert').textContent).toBe(es.unavailable)
  expect(screen.queryByRole('button', { name: 'Habilitar' })).toBeNull()
})

it.each([undefined, 'enabled', 'dismissed'])('keeps only safe connector navigation after a lost read (%s)', async (phase) => {
  const shared = catalog()
  await shown(props(undefined, connector, shared))
  cleanup()
  const value = props(phase ? { phase } : undefined, connector, shared)
  value.describe.mockResolvedValue(undefined)
  await shown(value)
  expect(screen.getByText('Usa documentos de Feishu')).toBeTruthy()
  expect(buttonLabels()).toEqual(phase === 'dismissed' ? ['Ver detalles: Feishu'] : ['Ver detalles: Feishu', es.connect])
  if (phase !== 'dismissed') {
    fireEvent.click(screen.getByRole('button', { name: es.connect }))
    expect(value.openDetails).toHaveBeenCalledOnce()
  }
  expect(value.act).not.toHaveBeenCalled()
})

it('keeps an unconfirmed action visible when the follow-up lookup is refused during reload', async () => {
  await shown(props({ phase: 'unconfirmed' }, { status: 'refused', reason: 'closing' }))
  expect(screen.getByRole('alert').textContent).toBe(es.unconfirmed)
  expect(screen.queryByText(es.closing)).toBeNull()
  expect(screen.getByRole('button', { name: es.retryLookup })).toBeTruthy()
})

it.each([true, false])('shows only the proposal identity without a cached lookup or a reply (throws: %s)', async (throws) => {
  const value = props()
  if (throws) value.describe.mockRejectedValue(new Error('connection reset'))
  else value.describe.mockResolvedValue(undefined)
  await shown(value)
  expect(screen.getByText(proposal.title)).toBeTruthy()
  expect(screen.getByText(es.official)).toBeTruthy()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

it.each([
  [es.install, 'installFailedToast'],
  [es.approveBuilds, 'installFailedToast'],
  [es.dismiss, 'dismissFailedToast'],
  [es.enable, 'enableFailedToast'],
  [es.retry, 'enableFailedToast'],
] as const)('preserves %s offline and reports a click without sending it', async (label, key) => {
  const details = label === es.enable || label === es.retry ? available : installable
  const retry = label === es.retry ? { phase: 'failed' } : undefined
  const decision = label === es.approveBuilds ? { phase: 'failed', data: { pendingBuilds: BUILDS } } : retry
  const value = props(decision, details)
  value.connected.mockReturnValue(false)
  value.describe.mockResolvedValue(undefined)
  value.catalog.set({ [value.proposal.details.name]: details })
  await shown(value)
  const before = buttonLabels()
  fireEvent.click(screen.getByRole('button', { name: label }))
  expect(value.reportFailure).toHaveBeenCalledExactlyOnceWith(key)
  expect(value.act).not.toHaveBeenCalled()
  expect(buttonLabels()).toEqual(before)
  expect(screen.queryByRole('alert')).toBeNull()
  if (label === es.approveBuilds) expect(screen.getByRole('listitem').textContent).toBe(BUILDS[0])
})

it('keeps installable artwork and actions after a lost read', async () => {
  const shared = catalog()
  await shown(props(undefined, installable, shared))
  cleanup()
  const value = props(undefined, installable, shared)
  value.describe.mockResolvedValue(undefined)
  await shown(value)
  expect(screen.getByText('Usa documentos, mensajes y otras funciones autorizadas de Feishu en las conversaciones.')).toBeTruthy()
  expect(buttonLabels()).toEqual([es.dismiss, es.install])
})

it('shows only the frame fallback when the card names no plugin', () => {
  const value = { ...props(), proposal: { ...proposal, details: {} } }
  render(<PluginCardBody {...value} />)
  expect(screen.getByText('frame fallback')).toBeTruthy()
  expect(screen.queryByText('Buscar sesiones antiguas')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
  expect(value.describe).not.toHaveBeenCalled()
})

it.each([
  [{ status: 'refused', reason: 'access-denied' }, es['access-denied']],
  [{ status: 'refused', reason: 'read-only' }, es.unavailable],
  [{ status: 'unconfirmed', reason: 'closing' }, es.unconfirmed],
] as const)('explains an unsuccessful click: %j', async (result, message) => {
  const value = props()
  value.act = vi.fn<Act>(async () => result)
  await shown(value)
  fireEvent.click(screen.getByRole('button', { name: 'Habilitar' }))
  expect((await screen.findByRole('alert')).textContent).toBe(message)
})

it('clears a local refusal only after a successful reconnect lookup without replaying the action', async () => {
  const value = props()
  const subscribeReset = vi.fn<PluginCardProps['subscribeReset']>(() => () => {})
  value.act.mockResolvedValue({ status: 'refused', reason: 'access-denied' })
  await shown({ ...value, subscribeReset })
  const reset = subscribeReset.mock.calls[0]![0]
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: es.enable })) })
  expect(screen.getByRole('alert').textContent).toBe(es['access-denied'])
  value.describe.mockResolvedValueOnce(undefined).mockResolvedValueOnce({ status: 'refused', reason: 'closing' })
  await act(async () => { reset() })
  expect(screen.getByRole('alert').textContent).toBe(es['access-denied'])
  await act(async () => { reset() })
  expect(screen.getByRole('alert').textContent).toBe(es['access-denied'])
  await act(async () => { reset() })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByRole('button', { name: es.enable }).hasAttribute('disabled')).toBe(false)
  expect(value.describe).toHaveBeenCalledTimes(5)
  expect(value.act).toHaveBeenCalledTimes(1)
})

it.each([true, false])('keeps a repeated refusal across reconnect (lookup finishes first: %s)', async (lookupFirst) => {
  const value = props()
  const subscribeReset = vi.fn<PluginCardProps['subscribeReset']>(() => () => {})
  const lookup = Promise.withResolvers<RecommendationDetails>()
  await shown({ ...value, subscribeReset })
  value.act.mockResolvedValue({ status: 'refused', reason: 'access-denied' })
  const enable = screen.getByRole('button', { name: es.enable })
  await act(async () => { fireEvent.click(enable) })
  expect(screen.getByRole('alert').textContent).toBe(es['access-denied'])
  value.describe.mockReturnValueOnce(lookup.promise)
  await act(async () => { subscribeReset.mock.calls[0]![0]() })
  const action = Promise.withResolvers<ActionCardResult>()
  value.act.mockReturnValueOnce(action.promise)
  await act(async () => {
    fireEvent.click(enable)
    if (lookupFirst) lookup.resolve(available)
    action.resolve({ status: 'refused', reason: 'access-denied' })
    if (!lookupFirst) lookup.resolve(available)
  })
  expect(screen.getByRole('alert').textContent).toBe(es['access-denied'])
})

it.each([
  [{ status: 'refused', reason: 'access-denied' }, 'access-denied'],
  [{ status: 'unconfirmed', reason: 'closing' }, 'unconfirmed'],
] as const)('keeps the version warning and announces a new %s outcome once', async (result, key) => {
  const value = props({ phase: 'failed', data: { errorCode: 'incompatible-version' } })
  value.act.mockResolvedValue(result)
  await shown(value)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: es.retry })) })
  expect(value.reportFailure).toHaveBeenCalledExactlyOnceWith(key)
  expect(screen.getByRole('alert').textContent).toBe(es['version-error'])
})

it.each([[es.enable, true], [es.enable, false], [es.dismiss, false]] as const)('reads once after a reload refusal without replaying %s (recovered: %s)', async (label, recovered) => {
  const value = props(undefined, { ...connector, enabled: false })
  value.act.mockResolvedValue({ status: 'refused', reason: 'closing' })
  await shown(value)
  const lookup = Promise.withResolvers<RecommendationDetails | undefined>()
  value.describe.mockReturnValueOnce(lookup.promise)
  vi.useFakeTimers()
  try {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: label })) })
    expect(screen.getByRole('button', { name: es.enable }).hasAttribute('disabled')).toBe(true)
    await act(async () => { lookup.resolve(recovered ? connector : undefined) })
    await act(async () => { await vi.runAllTimersAsync() })
    expect(value.describe).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(buttonLabels()).toContain(recovered ? es.connect : es.enable)
    expect(value.act).toHaveBeenCalledTimes(1)
    expect(value.reportFailure).toHaveBeenCalledExactlyOnceWith('closing')
  } finally {
    vi.useRealTimers()
  }
})

it.each([true, false])('reports a lost reply once without assuming failure (throws: %s)', async (throws) => {
  const value = props()
  if (throws) value.act.mockRejectedValue(new Error('connection reset'))
  else value.act.mockResolvedValue(undefined)
  await shown(value)
  fireEvent.click(screen.getByRole('button', { name: 'Habilitar' }))
  await waitFor(() => { expect(value.reportFailure).toHaveBeenCalledExactlyOnceWith('transport') })
  expect(screen.queryByRole('alert')).toBeNull()
})

it('keeps Connect account independent when the Connectors section is off', async () => {
  const value = props(undefined, connector)
  value.useConnectorPreview.mockReturnValue(undefined)
  await shown(value)
  expect(buttonLabels()).toEqual(['Ver detalles: Feishu', 'Conectar cuenta'])
  fireEvent.click(screen.getByRole('button', { name: 'Conectar cuenta' }))
  expect(value.openDetails).toHaveBeenCalledExactlyOnceWith('@deepseek-ai/dsh-feishu')
  expect(value.act).not.toHaveBeenCalled()
})

it.each([false, true])('opens installed connector details with Connectors off and the connector enabled=%s', async (enabled) => {
  const value = props(undefined, { ...connector, enabled })
  value.useConnectorPreview.mockReturnValue(undefined)
  await shown(value)
  fireEvent.click(screen.getByRole('button', { name: 'Ver detalles: Feishu' }))
  expect(value.openDetails).toHaveBeenCalledExactlyOnceWith('@deepseek-ai/dsh-feishu')
  expect(value.act).not.toHaveBeenCalled()
})

it('shows a connector the profile does not hold by its copied text without a details target, and installs it only on click', async () => {
  const value = props(undefined, installable)
  const pending = Promise.withResolvers<ActionCardResult | undefined>()
  value.act = vi.fn<Act>(() => pending.promise)
  const { container } = await shown(value)
  expect(screen.getByText('Feishu')).toBeTruthy()
  expect(screen.getByText('Complemento oficial').getAttribute('data-tone')).toBe('info')
  expect(screen.getByText('Usa documentos, mensajes y otras funciones autorizadas de Feishu en las conversaciones.')).toBeTruthy()
  expect(screen.queryByText(proposal.title)).toBeNull()
  expect(screen.getByAltText('').getAttribute('src')).toBe(installable.icon)
  expect(screen.queryByText(proposal.brief)).toBeNull()
  expect(container.querySelector('[aria-busy]')).toBeNull()
  expect(screen.queryByRole('status')).toBeNull()
  expect(buttonLabels()).toEqual(['Ahora no', 'Instalar y habilitar'])
  expect(value.act).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Instalar y habilitar' }))
  expect(value.act).toHaveBeenCalledExactlyOnceWith('enable')
  expect(screen.getByRole('button', { name: 'Instalando…' }).hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('button', { name: es.dismiss })).toBeNull()
  await act(async () => { pending.resolve({ status: 'settled', decision: { cardId, action: ACTION, phase: 'failed' } }) })
  expect(value.reportFailure).toHaveBeenCalledExactlyOnceWith('installFailedToast')
  expect(value.openDetails).not.toHaveBeenCalled()
})

it('lists the install scripts a failed installation reported and allows them on click', async () => {
  const value = props({ phase: 'failed', data: { errorCode: 'operation-error', pendingBuilds: BUILDS } }, installable)
  const pending = Promise.withResolvers<ActionCardResult | undefined>()
  value.act = vi.fn<Act>(() => pending.promise)
  await shown(value)
  expect(screen.getByRole('status').textContent).toBe(es['builds-blocked'])
  expect(within(screen.getByRole('list')).getAllByRole('listitem').map(item => item.textContent)).toEqual(BUILDS)
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: es.approveBuilds }))
  expect(value.act).toHaveBeenCalledExactlyOnceWith('approve')
  expect(screen.getByRole('button', { name: 'Instalando…' }).hasAttribute('disabled')).toBe(true)
  expect(screen.queryByRole('button', { name: es.dismiss })).toBeNull()
  await act(async () => { pending.resolve({ status: 'refused', reason: 'unavailable' }) })
  expect(screen.getByRole('alert').textContent).toBe(es.unavailable)
})

it.each([
  [{ phase: 'failed', data: { errorCode: 'unexpected-package' } }, es['install-failed'], undefined],
  [{ phase: 'failed', data: { errorCode: 'incompatible-version' } }, undefined, es['version-error']],
  [{ phase: 'unconfirmed' }, es.unconfirmed, undefined],
] as const)('offers to install again after %j', async (decision, status, alert) => {
  const value = props(decision, installable)
  await shown(value)
  expect(screen.queryByRole('status')?.textContent).toBe(status)
  expect(screen.queryByRole('alert')?.textContent).toBe(alert)
  expect(screen.queryByRole('list')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Instalar y habilitar' }))
  await waitFor(() => { expect(value.act).toHaveBeenCalledExactlyOnceWith('enable') })
})

it.each([
  [{ phase: 'enabled' }, undefined],
  [undefined, undefined],
] as const)('offers the account connection without an enabled badge after %j', async (decision, status) => {
  const value = props(decision, connector)
  await shown(value)
  const connect = screen.getByRole('button', { name: 'Conectar cuenta' })
  expect(screen.queryByRole('status')?.textContent).toBe(status)
  expect(screen.queryByText('Habilitado')).toBeNull()
  expect(buttonLabels()).toEqual(['Ver detalles: Feishu', 'Conectar cuenta'])
  fireEvent.click(connect)
  expect(value.openDetails).toHaveBeenCalledExactlyOnceWith('@deepseek-ai/dsh-feishu')
  expect(value.act).not.toHaveBeenCalled()
})

it('looks the plugin up again after an action whose recorded decision stays failed', async () => {
  const value = props({ phase: 'failed', data: { errorCode: 'operation-error', pendingBuilds: BUILDS } }, installable)
  await shown(value)
  expect(screen.getByText('Usa documentos, mensajes y otras funciones autorizadas de Feishu en las conversaciones.')).toBeTruthy()
  // The allowed scripts let the installation land, but the connector failed to start, so the decision is failed again.
  value.useConnectorPreview.mockReturnValue(vi.fn())
  value.describe.mockResolvedValue(connector)
  value.act.mockResolvedValue({ status: 'settled', decision: { cardId, action: ACTION, phase: 'failed', data: { errorCode: 'operation-error' } } })
  fireEvent.click(screen.getByRole('button', { name: 'Permitir estos scripts y reintentar' }))
  await screen.findByText('Usa documentos de Feishu')
  expect(screen.getByRole('button', { name: 'Ver detalles: Feishu' })).toBeTruthy()
  expect(value.describe).toHaveBeenCalledTimes(2)
  expect(screen.queryByText('Usa documentos, mensajes y otras funciones autorizadas de Feishu en las conversaciones.')).toBeNull()
})

it('keeps the failure of an enabled connector whose last decision failed, without the account connection', async () => {
  await shown(props({ phase: 'failed', data: { errorCode: 'operation-error' } }, connector))
  expect(screen.getByRole('status').textContent).toBe(es.failed)
  expect(screen.getByRole('alert').textContent).toBe(es['management-error'])
  expect(screen.queryByRole('button', { name: 'Conectar cuenta' })).toBeNull()
  expect(buttonLabels()).toEqual(['Ver detalles: Feishu'])
})

it('offers the account connection without a status for a phase it has no copy for', async () => {
  await shown(props({ phase: 'archived' }, connector))
  expect(screen.queryByRole('status')).toBeNull()
  expect(buttonLabels()).toEqual(['Ver detalles: Feishu', 'Conectar cuenta'])
})

it('keeps a recorded dismissal read-only without a status label', async () => {
  await shown(props({ phase: 'dismissed' }, installable))
  expect(screen.getByText('Feishu')).toBeTruthy()
  expect(screen.queryByRole('status')).toBeNull()
  expect(screen.queryByRole('button')).toBeNull()
})

it('keeps a dismissed card closed after its connector was enabled elsewhere', async () => {
  await shown(props({ phase: 'dismissed' }, connector))
  expect(screen.queryByRole('status')).toBeNull()
  expect(buttonLabels()).toEqual(['Ver detalles: Feishu'])
})

it('offers Enable without the account connection for an installed connector that is off', async () => {
  await shown(props(undefined, { ...connector, enabled: false }))
  expect(buttonLabels()).toEqual(['Ver detalles: Feishu', 'Ahora no', 'Habilitar'])
})

it('lets a connector that left the profile replace its remembered catalog text', async () => {
  const shared = catalog()
  await shown(props(undefined, connector, shared))
  cleanup()
  await shown(props(undefined, installable, shared))
  expect(screen.queryByRole('button', { name: 'Conectar cuenta' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Ver detalles: Feishu' })).toBeNull()
  expect(buttonLabels()).toEqual(['Ahora no', 'Instalar y habilitar'])
  expect(screen.getByText('Usa documentos, mensajes y otras funciones autorizadas de Feishu en las conversaciones.')).toBeTruthy()
})
