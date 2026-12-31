/** Models section registration: slot declaration injection, the locale-following label thunk, and HMR recovery. */
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { ModelCatalogState, ModelDirectoryResolver } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { resolveSlotLabel, type PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { RemoteError, TestRemote } from '@deepseek-ai/dsh-client-test-runtime'
import { remoteDefaultResponses } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/remote-default-responses.ts'
import { ok, RemoteMock } from '@deepseek-ai/dsh-remote-mock'
import { apply as settingsApply, inject as settingsInject } from '@deepseek-ai/dsh-client-ui-settings/client'
import { apply, inject, refreshIfLoaded } from '@deepseek-ai/dsh-client-ui-settings-models/client'
import { ModelsSection } from '../src/client/ModelsSection.tsx'
import { es } from '../src/client/locales.ts'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { ProviderOnboardingDialog } from '../src/client/ProviderOnboardingDialog.tsx'

// These specs assert the shipped Spanish copy. The lane has no jsdom `window`,
// so browser-language detection never runs and a fresh LocaleRuntime opens on
// FALLBACK_LOCALE (en); bench stages es explicitly on the locale instead.

const catalog = { default: { provider: 'p', model: 'm' }, groups: [], routableProviders: [], failures: [] }

async function bench(isLoopback = true, mock = RemoteMock.create().load(remoteDefaultResponses), services: object = {}) {
  onTestFinished(() => { mock.assertNoUnmatched() })
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  const locale = new LocaleRuntime(ctx)
  locale.setLocale('es')
  ctx.provide('locale', locale)
  const remote = new TestRemote(ctx, {
    authorization: {
      flows: vi.fn(() => Promise.resolve({ ok: true, value: [] })),
    },
    credentials: {
      describe: vi.fn(() => Promise.resolve({ ok: true, value: {} })),
      set: vi.fn(),
      unset: vi.fn(),
    },
    llm: {
      listProviders: vi.fn(() => Promise.resolve({ ok: true, value: [] })),
      listConfigurableProviders: vi.fn(() => Promise.resolve({ ok: true, value: [] })),
      discoverModels: vi.fn(() => Promise.resolve({ ok: true, value: [] })),
      ...services,
    },
    session: {
      setDefaultModel: vi.fn(() => Promise.resolve({ ok: true, value: undefined })),
    },
    settings: mock.remote.settings,
    models: { catalog: vi.fn(() => Promise.resolve({ ok: true, value: catalog })) },
  })
  // The fixed Host facts the settings provider reads its persistence from.
  remote.$host = { home: undefined, isLoopback }
  await ctx.plugin({ inject: [...settingsInject], apply: settingsApply }).await()
  return { ctx, slots: ctx.get('slots') as SlotRegistry, locale, remote }
}

function declare(slots: SlotRegistry): () => void {
  return slots.register(
    {
      name: 'root',
      children: {
        'settings.section': { kind: 'list', scope: 'root' },
        'settings.onboarding': { kind: 'list', scope: 'root' },
      },
    } as never,
    () => null,
  )
}

describe('ui-settings-models apply', () => {
  it('declares the services it uses', () => {
    expect(inject).toEqual([
      'slots', 'locale', 'remote', 'remote:authorization', 'remote:credentials', 'remote:llm', 'remote:settings', 'remote:session', 'remote:models',
      'configForms', 'settingsSchema',
    ])
  })

  it('registers the models nav entry for declarations before or after apply', async () => {
    const before = await bench()
    declare(before.slots)
    await before.ctx.plugin({ inject: [...inject], apply }).await()
    const entry = before.slots.entries('settings.section')[0]!
    expect(entry.component).toBe(ModelsSection)
    expect(entry.options).toMatchObject({ id: 'models', order: 10 })
    // The section claims its two extension seats in the same registration.
    expect(before.slots.spec('settings.models.provider-card')).toMatchObject({ kind: 'keyed', scope: 'root' })
    expect(before.slots.spec('settings.models.footer')).toMatchObject({ kind: 'list', scope: 'root' })
    // The nav label is a locale-following thunk; owners resolve at read time.
    expect(resolveSlotLabel(entry.options.label)).toBe('Modelos')
    const injected = (entry.inject as unknown as () => import('../src/client/ModelsSection.tsx').ModelsSectionInjected)()
    expect(injected.t('nav')).toBe('Modelos')
    expect(injected.t('deleteTitle')).toBe('¿Eliminar {provider}?')
    expect(typeof injected.controller.load).toBe('function')
    expect(injected.hooks.snapshot).toBe(injected.controller.store)
    expect(typeof injected.operations.writeSettings).toBe('function')
    const onboarding = before.slots.entries('settings.onboarding')
    expect(onboarding).toHaveLength(1)
    const providerEntry = onboarding.find(entry => entry.options.id === 'provider-onboarding')!
    expect(providerEntry.component).toBe(ProviderOnboardingDialog)
    expect(providerEntry.options).toMatchObject({ id: 'provider-onboarding', order: 0 })
    const providerInjected = (
      providerEntry.inject as () => import('../src/client/ProviderOnboardingDialog.tsx').ProviderOnboardingInjected & Record<string, unknown>
    )()
    expect(providerInjected.hooks.models).toBe(injected.controller.store)
    expect(typeof providerInjected.operations.storeCredential).toBe('function')

    const after = await bench()
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    expect(after.slots.entries('settings.section')).toHaveLength(0)
    expect(after.slots.entries('settings.onboarding')).toHaveLength(0)
    declare(after.slots)
    await Promise.resolve()
    expect(after.slots.entries('settings.section')[0]!.component).toBe(ModelsSection)
    expect(after.slots.entries('settings.onboarding')).toHaveLength(1)
    // The self-inflicted ledger notifications hit the duplicate guard.
    expect(after.slots.entries('settings.section')).toHaveLength(1)
  })

  it('the label thunk follows the active locale without re-registration', async () => {
    const b = await bench()
    declare(b.slots)
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    b.locale.setLocale('en')
    expect(resolveSlotLabel(b.slots.entries('settings.section')[0]!.options.label)).toBe('Models')
    const injected = b.slots.entries('settings.section')[0]!.inject as unknown as () => import('../src/client/ModelsSection.tsx').ModelsSectionInjected
    expect(injected().t('deleteTitle')).toBe('Delete {provider}?')
    b.locale.setLocale('es')
    expect(resolveSlotLabel(b.slots.entries('settings.section')[0]!.options.label)).toBe('Modelos')
    expect(injected().t('deleteTitle')).toBe('¿Eliminar {provider}?')
  })

  it('locale change while the slot is undeclared stays a no-op', async () => {
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    b.locale.setLocale('en')
    expect(b.slots.entries('settings.section')).toHaveLength(0)
    b.locale.setLocale('es')
  })

  it('re-registers after an HMR collapse re-declares the slot (stale disposer must not block)', async () => {
    const b = await bench()
    const redeclare = declare(b.slots)
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    expect(b.slots.entries('settings.section')).toHaveLength(1)
    // Declarer unload: the cascade removes our entry while our local
    // disposer variable goes stale.
    redeclare()
    expect(b.slots.entries('settings.section')).toHaveLength(0)
    expect(b.slots.entries('settings.onboarding')).toHaveLength(0)
    declare(b.slots)
    await Promise.resolve()
    expect(b.slots.entries('settings.section')[0]!.component).toBe(ModelsSection)
    expect(b.slots.entries('settings.onboarding')).toHaveLength(1)
    // The locale path also recovers through the same ledger re-check.
    b.locale.setLocale('en')
    expect(resolveSlotLabel(b.slots.entries('settings.section')[0]!.options.label)).toBe('Models')
    b.locale.setLocale('es')
  })

  it('accepts extension entries under the declared seats and cascades them with the declarer', async () => {
    const b = await bench()
    declare(b.slots)
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    // A keyed card extension and a footer entry register through the ordinary
    // ledger once the section's registration declared the seats.
    const disposeCard = b.slots.register(
      { name: 'settings.models.provider-card', key: 'llm-pi-ai' } as never,
      () => null,
    )
    b.slots.register({ name: 'settings.models.footer', id: 'extra', order: 0 } as never, () => null)
    expect(b.slots.entries('settings.models.provider-card')).toHaveLength(1)
    expect(b.slots.entries('settings.models.footer')).toHaveLength(1)
    // Extension-side HMR safety: its own disposer removes the entry.
    disposeCard()
    expect(b.slots.entries('settings.models.provider-card')).toHaveLength(0)
    // Declarer unload cascades whatever extension entries remain.
    await fiber.dispose()
    expect(b.slots.entries('settings.models.footer')).toHaveLength(0)
  })

  async function pluginModels(ready?: { value: ModelCatalog; occupied: string[] }) {
    const mock = RemoteMock.create().load(remoteDefaultResponses)
    const taskRows = ready?.value.auxiliarySlots?.map(task => task.settingsNs) ?? ['auxiliary-model-session-title']
    const namespaces = ['auxiliary-model', ...taskRows].map(ns => ({
      ns, revision: 1, schema: {}, value: {}, applies: 'live' as const, secrets: [], autoGenerate: false,
    }))
    mock.remote.settings.describe.mockResolvedValue(ok({ writable: true, hasDocument: false, namespaces }))
    const { ctx, slots } = await bench(true, mock)
    onTestFinished(() => ctx.fiber.dispose())
    const source = createSnapshotStore<ModelCatalogState>({
      status: 'loading', value: null, error: null,
    })
    const refreshCatalog = vi.fn<ModelDirectoryResolver['refreshCatalog']>().mockResolvedValue(undefined)
    const service: Pick<ModelDirectoryResolver, 'catalogState' | 'refreshCatalog' | 'readCatalog'> = {
      catalogState: source, refreshCatalog, readCatalog: async () => source.getSnapshot(),
    }
    ctx.provide('modelDirectories', service as ModelDirectoryResolver)
    slots.register({
      name: 'root',
      children: {
        'plugins.bundle.settings': { kind: 'list', scope: 'root' }, 'plugins.item': { kind: 'list', scope: 'root' },
        'settings.section': { kind: 'list', scope: 'root' },
      },
    }, ({ renderSlot }: PropsRenderSlots<'plugins.item' | 'plugins.bundle.settings'>) =>
      renderSlot('plugins.item', { view: 'summary' }))
    if (ready) {
      for (const id of ready.occupied) slots.register({ name: 'plugins.item', id }, () => null)
      source.set({ status: 'ready', error: null, value: ready.value })
    }
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await ctx.fiber.await()
    const bundle = slots.entries('plugins.bundle.settings')[0]!
    const injected = (bundle.inject as () => {
      reload(): Promise<string | null>
    })()
    expect(injected).toHaveProperty('hooks.catalog', source)
    return { source, slots, fiber, injected, refreshCatalog, settings: ctx.configForms.describe(), mock }
  }

  it('recovers the shared catalog and built-in task page from Models retry', async () => {
    const { source, slots, refreshCatalog, settings, mock } = await pluginModels()
    await settings.ensure()
    const namespace = settings.getSnapshot().view!.namespaces[0]!
    source.set({ status: 'error', value: null, error: 'offline' })
    const entry = slots.entries('settings.section')[0]!
    const { controller } = (entry.inject!() as object) as import('../src/client/ModelsSection.tsx').ModelsSectionInjected
    await controller.load()
    expect(controller.store.getSnapshot().auxiliary).toMatchObject({ error: es.loadFailed })
    expect(slots.entries('plugins.item')).toHaveLength(0)

    const recovered: ModelCatalog = {
      ...catalog, auxiliarySlots: [{
        id: 'session-title', settingsNs: 'auxiliary-model-session-title', label: 'Titles', defaultModel: 'auxiliary', defaultEffort: 'lowest',
      }],
    }
    refreshCatalog.mockImplementationOnce(async () => {
      source.set({ status: 'ready', value: recovered, error: null })
    })
    await expect(controller.reloadAuxiliary()).resolves.toBeNull()
    expect(refreshCatalog).toHaveBeenCalledOnce()
    expect(controller.store.getSnapshot().auxiliary).toEqual({ catalog: recovered, namespace })
    expect(slots.entries('plugins.item')).toHaveLength(1)

    mock.remote.settings.describe.mockResolvedValueOnce(ok({ writable: true, hasDocument: false, namespaces: [namespace] }))
    await settings.ensure({ refresh: true })
    expect(slots.entries('plugins.item')).toHaveLength(0)
    mock.remote.settings.describe.mockResolvedValueOnce({
      ok: false, error: new RemoteError('gateway/internal', 'read failed', {}),
    })
    await expect(controller.reloadAuxiliary()).resolves.toBe(es.auxiliarySettingsFailed)
    expect(controller.store.getSnapshot().auxiliary).toEqual({ error: es.auxiliarySettingsFailed })
    await expect(controller.reloadAuxiliary()).resolves.toBeNull()
    expect(controller.store.getSnapshot().auxiliary).toEqual({ catalog: recovered, namespace })
    expect(slots.entries('plugins.item')).toHaveLength(1)
  })

  it('waits for both plugin settings and catalog retries and reports their failures', async () => {
    const { injected, settings, source, refreshCatalog, mock } = await pluginModels()
    const pending = Promise.withResolvers<undefined>()
    refreshCatalog.mockReturnValueOnce(pending.promise)
    const retry = injected.reload()
    await settings.ensure()
    source.set({ value: null, status: 'error', error: 'catalog offline' })
    pending.resolve(undefined)
    await expect(retry).resolves.toBe(es.loadFailed)
    expect(refreshCatalog).toHaveBeenCalledOnce()
    mock.remote.settings.describe.mockResolvedValueOnce({
      ok: false, error: new RemoteError('gateway/internal', 'read failed', {}),
    })
    await expect(injected.reload()).resolves.toBe(es.auxiliarySettingsFailed)
    source.set({ value: catalog, status: 'ready', error: null })
    await expect(injected.reload()).resolves.toBeNull()
  })

  it('moves the title controls from the built-in list to the active bundle and removes stale registrations', async () => {
    const { source, slots, fiber } = await pluginModels()
    const task = {
      id: 'session-title', settingsNs: 'auxiliary-model-session-title', label: { en: 'Titles', es: 'Títulos' }, defaultModel: 'auxiliary', defaultEffort: 'lowest',
    } as const
    const set = (rowId?: string) => {
      const descriptor = rowId === undefined ? task : { ...task, rowId }
      source.set({ status: 'ready', error: null, value: { ...catalog, auxiliarySlots: [descriptor] } })
    }
    expect(slots.entries('plugins.item')).toHaveLength(0)
    set()
    await vi.waitFor(() => { expect(slots.entries('plugins.item')).toHaveLength(1) })
    const first = slots.entries('plugins.item')[0]!
    expect(resolveSlotLabel(first.options.label)).toBe('Títulos')
    expect((first.inject as () => object)()).toMatchObject({ taskId: task.id })
    set()
    expect(slots.entries('plugins.item')[0]).toBe(first)
    const renamed = { ...task, label: { en: 'New titles', es: 'Títulos nuevos' } }
    source.set({ status: 'ready', error: null, value: { ...catalog, auxiliarySlots: [renamed] } })
    expect(resolveSlotLabel(slots.entries('plugins.item')[0]!.options.label)).toBe('Títulos nuevos')
    const current = slots.entries('plugins.item')[0]
    source.set({ status: 'ready', error: null, value: { ...catalog, auxiliarySlots: [structuredClone(renamed)] } })
    expect(slots.entries('plugins.item')[0]).toBe(current)
    set('optional-session-title-all-prompts')
    await vi.waitFor(() => { expect(slots.entries('plugins.item')).toHaveLength(0) })
    source.set({ value: null, status: 'idle', error: null })
    expect(slots.entries('plugins.item')).toHaveLength(0)
    set()
    await vi.waitFor(() => { expect(slots.entries('plugins.item')).toHaveLength(1) })
    await fiber.dispose()
    set()
    expect(slots.entries('plugins.item')).toHaveLength(0)
    expect(slots.entries('plugins.bundle.settings')).toHaveLength(0)
  })

  it('isolates occupied plugin ids on initial catalog sync and releases the subscription on unload', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => { report.mockRestore() })
    const occupied = ['shell', 'auxiliary-model:blocked']
    const auxiliarySlots = ['shell', 'blocked', 'after'].map(id => ({
      id, settingsNs: `auxiliary-model-${id}`, label: id, defaultModel: 'auxiliary' as const, defaultEffort: 'lowest' as const,
    }))
    const { source, slots, fiber } = await pluginModels({ occupied, value: { ...catalog, auxiliarySlots } })
    const ids = () => slots.entries('plugins.item').map(entry => entry.options.id)
    expect(ids()).toEqual([...occupied, 'auxiliary-model:shell', 'auxiliary-model:after'])
    expect(report).toHaveBeenCalledWith(expect.stringContaining('blocked'), expect.any(Error))
    await fiber.dispose()
    const read = vi.spyOn(source, 'getSnapshot')
    source.set({ status: 'ready', error: null, value: { ...catalog, auxiliarySlots: auxiliarySlots.slice(1) } })
    expect(read).not.toHaveBeenCalled()
    expect(ids()).toEqual(occupied)
  })

  it('registers the es/en nav dictionaries and disposes everything with the fiber', async () => {
    const b = await bench()
    declare(b.slots)
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(b.locale.bind('settings.models')('nav')).toBe('Modelos')
    await fiber.dispose()
    expect(b.slots.entries('settings.section')).toHaveLength(0)
    expect(b.slots.entries('settings.onboarding')).toHaveLength(0)
    // The (ns, locale) seats are free again — the dictionary disposers ran.
    expect(() => b.locale.register('settings.models', 'es', {})).not.toThrow()
    expect(() => b.locale.register('settings.models', 'en', {})).not.toThrow()
  })

})

describe('pushed invalidations', () => {
  it('ignores invalidations before the page ever loaded', async () => {
    const b = await bench()
    declare(b.slots)
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    // The fake wire face has no methods: a fetch attempt would throw.
    b.remote.emit('settings/document-updated', ['llm-pi-ai', 1])
    b.remote.emit('credentials/reference-updated', ['OPENAI_API_KEY'])
    b.remote.emit('llm/adapters-updated', [])
    b.ctx.emit('connection/reset')
  })

  it('refreshes a loaded page and skips an idle one', () => {
    const loads: number[] = []
    const controller = {
      store: { getSnapshot: () => ({ status: 'ready' }) },
      load: () => { loads.push(1); return Promise.resolve() },
    }
    refreshIfLoaded(controller as import('../src/client/store.ts').ModelsSettingsStore)
    expect(loads).toHaveLength(1)
    const idle = {
      store: { getSnapshot: () => ({ status: 'idle' }) },
      load: () => { loads.push(2); return Promise.resolve() },
    }
    refreshIfLoaded(idle as import('../src/client/store.ts').ModelsSettingsStore)
    expect(loads).toHaveLength(1)
  })

  it('routes pushed credential invalidation into the shared onboarding join', async () => {
    const b = await bench()
    declare(b.slots)
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    const entry = b.slots.entries('settings.onboarding')
      .find(candidate => candidate.options.id === 'provider-onboarding')!
    const injected = (
      entry.inject as unknown as
      () => import('../src/client/ProviderOnboardingDialog.tsx').ProviderOnboardingInjected
    )()
    injected.controller.store.update((state) => { state.status = 'ready' })
    const load = vi.spyOn(injected.controller, 'load').mockResolvedValue()
    b.remote.emit('credentials/reference-updated', ['DEEPSEEK_API_KEY'])
    b.remote.emit('llm/models-updated', ['llm-pi-ai'])
    b.remote.emit('auxiliary-model/changed', [])
    expect(load).toHaveBeenCalledTimes(3)
  })

  it('joins the refreshed mirror view on a settings invalidation', async () => {
    const mock = RemoteMock.create().load(remoteDefaultResponses)
    const namespace = { ns: 'llm-test', schema: {}, value: {}, autoGenerate: true, applies: 'live' as const, secrets: [], revision: 1 }
    const document = { writable: true, hasDocument: false, namespaces: [namespace] }
    const describe = mock.remote.settings.describe
    describe.mockResolvedValue(ok(document))
    const listProviders = vi.fn(() => Promise.resolve({ ok: true as const, value: [] }))
    const b = await bench(true, mock, { listProviders })
    declare(b.slots)
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    const entry = b.slots.entries('settings.section')
      .find(candidate => candidate.options.id === 'models')!
    const injected = (
      entry.inject as unknown as
      () => import('../src/client/ModelsSection.tsx').ModelsSectionInjected
    )()
    await injected.controller.load()
    expect(injected.hooks.snapshot.getSnapshot().namespaces.get('llm-test')?.revision).toBe(1)

    describe.mockResolvedValue(ok({ ...document, namespaces: [{ ...namespace, revision: 2 }] }))
    b.remote.emit('settings/document-updated', ['llm-test', 2])

    await vi.waitFor(() => {
      expect(injected.hooks.snapshot.getSnapshot().namespaces.get('llm-test')?.revision).toBe(2)
    })
    expect(describe).toHaveBeenCalledTimes(2)
  })
})
