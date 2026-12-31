// @vitest-environment jsdom
/** Section, setup-card, and hand-written editor behavior over a scripted wire face. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Schema from '@deepseek-ai/schemastery'
import { auxiliaryActions } from '../src/client/AuxiliaryModels.tsx'
import { PluginModels } from '../src/client/PluginModels.tsx'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelDirectoryResolver } from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { PluginsSubject } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import { Context } from '@deepseek-ai/cordis'
import { bindSnapshotSelector, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type {
  CredentialInfo, RemoteResult, SettingsNamespaceView,
} from '@deepseek-ai/dsh-api-remotes/client'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import {
  ModelsSection, needsSetup, providerCopy, providerTargetLabel, removeProviderProfile,
} from '../src/client/ModelsSection.tsx'
import type { ModelsSectionInjected, ModelsSectionProps } from '../src/client/ModelsSection.tsx'
import { pathOps } from '../src/client/ProviderEditor.tsx'
import {
  DeepSeekModelsEditor, formatCapacity, modelDrafts, modelRowFailures, parseCapacity, validateDeepSeekModels,
} from '../src/client/DeepSeekModelsEditor.tsx'
import { apiKeyFailure } from '../src/client/apiKey.ts'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { deriveKeyRef, ModelsSettingsStore } from '../src/client/store.ts'
import { createModelsOperations } from '../src/client/operations.ts'
import type { ModelsOperations } from '../src/client/operations.ts'
import type { ProviderRow } from '../src/client/store.ts'
import { en, es, el, fr } from '../src/client/locales.ts'
import { settingsSchema } from './settings-schema.client.ts'

afterEach(cleanup)

const t: ModelsSectionInjected['t'] = key => en[key]
const OPENAI_TARGET = { provider: 'openai', displayName: 'openai' }
const openaiCopy = (template: string): string => providerCopy(template, OPENAI_TARGET)
const DEEPSEEK_TARGET = { provider: 'deepseek-official', displayName: 'DeepSeek' }
const deepSeekCopy = (template: string): string => providerCopy(template, DEEPSEEK_TARGET)

/** One model row's fold button (1-based, as the labels read). */
function rowToggle(position: number): HTMLElement {
  return screen.getByLabelText(`${en.modelAdvanced} ${String(position)}`)
}

/** Unfold one model row, where its fields live; a row that is already unfolded stays so. */
function expandRow(position: number): void {
  const toggle = rowToggle(position)
  if (toggle.getAttribute('aria-expanded') === 'false') fireEvent.click(toggle)
}

/** The model ID each folded row names in its text, in row order. */
function foldedModelIds(): (string | null)[] {
  return [...document.querySelectorAll('[data-row-key] [class*="modelSummaryId"]')].map(id => id.textContent)
}

/** The footer of the one editor card on the page, found by its commit label: its notes and its two actions. */
function editorFooter(submitLabel: string = en.apply): HTMLElement {
  const footer = screen.getByText(submitLabel).closest<HTMLElement>('[class*="editorFooter"]')
  if (footer === null) throw new Error('the editor card has no footer')
  return footer
}

/** The notes of the one editor card on the page: what its footer says before its actions. */
function editorNotes(submitLabel: string = en.apply): string | null {
  return editorFooter(submitLabel).querySelector('[class*="editorNotes"]')?.textContent ?? null
}

/**
 * The reason a refused save put under one model field: the text the invalid
 * input is described by, inside the input's own label. Null while the field is
 * not marked.
 */
function refusalOf(field: HTMLElement): string | null {
  if (field.getAttribute('aria-invalid') !== 'true') return null
  const reason = field.closest('label')?.querySelector(`[id="${field.getAttribute('aria-describedby') ?? ''}"]`)
  return reason?.textContent ?? null
}

/** The capacity inputs of every open row, in row order. */
function capacityInputs(label: string): HTMLInputElement[] {
  return screen.getAllByLabelText<HTMLInputElement>(new RegExp(label))
}

/** Form of one pi-ai route's profile: a dict entry of the adapter row, and the whole form of a provider row. */
const PiAiProfile = Schema.object({
  apiKeyEnv: Schema.string().role('credential-ref'),
  api: Schema.union(['openai-completions', 'openai-responses', 'anthropic-messages']),
  baseURL: Schema.string(),
  reasoning: Schema.union(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']),
  headers: Schema.dict(Schema.string()),
})

const PiAiConfig = Schema.object({ providers: Schema.dict(PiAiProfile) })

const DeepSeekConfig = Schema.object({
  apiKeyEnv: Schema.string().role('credential-ref'),
  baseURL: Schema.string().pattern(/^https:\/\//),
  reasoningEffort: Schema.union(['off', 'low', 'high', 'max']),
  defaultContextWindow: Schema.number().step(1).min(1),
  models: Schema.array(Schema.object({
    id: Schema.string().required(),
    name: Schema.string(),
    description: Schema.string(),
    contextWindow: Schema.number().step(1).min(1),
  // The adapter declares its catalog as a schema default rather than a
  // composition entry, which is what the restore-defaults path has to read.
  })).default([
    {
      id: 'deepseek-v4-flash',
      name: 'DeepSeek-V4-Flash',
      description: '',
      contextWindow: 1_000_000,
    },
    {
      id: 'deepseek-v4-pro',
      name: 'DeepSeek-V4-Pro',
      description: '',
      contextWindow: 1_000_000,
    },
  ]),
})

const DEFAULT_DEEPSEEK_MODELS = [
  {
    id: 'deepseek-v4-flash',
    name: 'DeepSeek-V4-Flash',
    description: 'Preserved hidden detail',
    contextWindow: 1_000_000,
  },
  { id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro', contextWindow: 1_000_000 },
]

function wireNamespaces(): SettingsNamespaceView[] {
  return [
    {
      ns: 'llm-deepseek',
      schema: JSON.parse(JSON.stringify(DeepSeekConfig.toJSON())) as JsonValue,
      value: {
        apiKeyEnv: 'DEEPSEEK_API_KEY',
        baseURL: 'https://base',
        defaultContextWindow: 1_000_000,
        maxTokens: 256_000,
        models: DEFAULT_DEEPSEEK_MODELS,
      },
      base: { defaultContextWindow: 1_000_000, maxTokens: 256_000, models: DEFAULT_DEEPSEEK_MODELS },
      user: { baseURL: 'https://base' },
      autoGenerate: true, applies: 'live',
      secrets: [],
      revision: 0,
    },
    {
      ns: 'llm-plain',
      schema: JSON.parse(JSON.stringify(Schema.object({
        profiles: Schema.dict(Schema.object({ note: Schema.string() })),
      }).toJSON())) as JsonValue,
      value: {},
      autoGenerate: true, applies: 'live',
      secrets: [],
      revision: 0,
    },
    {
      ns: 'llm-pi-ai',
      schema: JSON.parse(JSON.stringify(PiAiConfig.toJSON())) as JsonValue,
      value: { providers: { openai: { apiKeyEnv: 'OPENAI_API_KEY', baseURL: 'https://proxy', headers: { 'X-Team': 'a' } }, zombie: {} } },
      user: { providers: { openai: { apiKeyEnv: 'OPENAI_API_KEY', baseURL: 'https://proxy', headers: { 'X-Team': 'a' } }, zombie: {} } },
      autoGenerate: true, applies: 'live',
      secrets: [],
      revision: 0,
    },
    {
      ns: 'subagent-model-selection',
      schema: JSON.parse(JSON.stringify(Schema.object({ enabled: Schema.boolean().default(false) }).toJSON())) as JsonValue,
      value: { enabled: false },
      autoGenerate: true, applies: 'live',
      secrets: [],
      revision: 4,
    },
  ]
}

/** Credentials answers over the Remote carrier, which has no envelope. */
function remoteOk<T>(value: T) {
  return { ok: true as const, value }
}
/** The codes this page's scripted Host answers refuse with. */
type RefusalCode = 'credential/rejected' | 'gateway/internal' | 'settings/conflict' | 'settings/rejected'

/** One refusal per code, each carrying the details its own code declares. */
const REFUSALS: { [Code in RefusalCode]: (message: string) => RemoteError<Code> } = {
  'credential/rejected': message => new RemoteError('credential/rejected', message, { ref: 'DEEPSEEK_API_KEY' }),
  'gateway/internal': message => new RemoteError('gateway/internal', message, {}),
  'settings/conflict': message =>
    new RemoteError('settings/conflict', message, { ns: 'llm-pi-ai', expected: 4, actual: 5 }),
  'settings/rejected': message => new RemoteError('settings/rejected', message, { ns: 'llm-pi-ai' }),
}
function remoteFail(message: string, code: RefusalCode = 'credential/rejected') {
  return { ok: false as const, error: REFUSALS[code](message) }
}

function scriptedFace(overrides: {
  update?: ReturnType<typeof vi.fn>
  mutate?: ReturnType<typeof vi.fn>
  set?: ReturnType<typeof vi.fn>
  unset?: ReturnType<typeof vi.fn>
} = {}) {
  const providerNamespace = wireNamespaces().find(view => view.ns === 'llm-pi-ai')!
  const update = overrides.update ?? vi.fn(() => Promise.resolve(remoteOk(providerNamespace)))
  const mutate = overrides.mutate ?? vi.fn(() => Promise.resolve(remoteOk(providerNamespace)))
  const set = overrides.set ?? vi.fn(() => Promise.resolve(remoteOk(undefined)))
  const unset = overrides.unset ?? vi.fn(() => Promise.resolve(remoteOk(undefined)))
  const face = {
    llm: {
      listProviders: vi.fn((): ReturnType<PageContext['remote']['llm']['listProviders']> => Promise.resolve(remoteOk([
        { id: 'deepseek-official', name: 'DeepSeek' },
        { id: 'openai', name: 'openai' },
      ]))),
      listConfigurableProviders: vi.fn(() => Promise.resolve(remoteOk([
        { provider: 'deepseek-official', displayName: 'DeepSeek', settingsNs: 'llm-deepseek', settingsPath: [], active: true },
        { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'], active: true },
        { provider: 'anthropic', displayName: 'anthropic', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'anthropic'], active: false },
        { provider: 'zombie', displayName: 'zombie', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'zombie'], active: false },
        { provider: 'broken', displayName: 'broken', settingsNs: 'llm-pi-ai', settingsPath: ['nope', 'x'], active: false },
        { provider: 'plain', displayName: 'plain', settingsNs: 'llm-plain', settingsPath: ['profiles', 'plain'], active: false },
      ].map(({ active: _active, ...entry }) => entry)))),
      discoverModels: vi.fn(() => Promise.resolve(remoteOk<Array<{ id: string }>>([]))),
    },
    settings: {
      describe: vi.fn(() => Promise.resolve(remoteOk({ writable: true, hasDocument: false, namespaces: wireNamespaces() }))),
      update,
      mutate,
    },
    authorization: {
      flows: vi.fn(() => Promise.resolve(remoteOk<never[]>([]))),
    },
    credentials: {
      // Typed as the Remote answer rather than the success branch alone: a
      // case that scripts a refusal replaces this mock.
      describe: vi.fn((refs: string[]): Promise<RemoteResult<Record<string, CredentialInfo>>> =>
        Promise.resolve(remoteOk(
          Object.fromEntries(refs.map(ref => [ref, {
            configured: ref === 'OPENAI_API_KEY',
            ...ref === 'OPENAI_API_KEY' ? { source: 'file', masked: '••••••••' } : {},
            writable: true,
          }])),
        ))),
      set,
      unset,
    },
  }
  return { face, update, mutate, set, unset }
}

type PageContext = ConstructorParameters<typeof ModelsSettingsStore>[0]

/**
 * The page plugin's context, scripted down to the namespaces the page reaches.
 * One context per face, as in production: an editor effect keyed by the context
 * would otherwise re-probe on every render.
 */
const contexts = new WeakMap<object, PageContext>()
function ctxWith(face: object): PageContext {
  const existing = contexts.get(face)
  if (existing !== undefined) return existing
  const ctx = Object.assign(new Context(), { remote: { ...face, models: {} } })
  contexts.set(face, ctx)
  return ctx
}

/**
 * The cards' injected Host operations over the same script, bound once per face
 * as the plugin body binds them: an editor effect keyed by this face would
 * otherwise re-probe on every render.
 */
const operations = new WeakMap<object, ModelsOperations>()
function operationsWith(face: object): ModelsOperations {
  const existing = operations.get(face)
  if (existing !== undefined) return existing
  const bound = createModelsOperations(ctxWith(face))
  operations.set(face, bound)
  return bound
}

/** One recorded child-slot dispatch: seat name, owner share, kind options. */
type RenderSlotCall = [name: string, owner: Record<string, unknown>, opts?: { entryKey?: string }]

/** Child-slot dispatch stub: records every seat occurrence, renders nothing. */
function stubRenderSlot() {
  return vi.fn((..._call: RenderSlotCall) => null)
}

/** The provider-card seat dispatches a stub recorded, as (route id, configured, keyConfigured, entryKey). */
function cardSeatCalls(
  renderSlot: ReturnType<typeof stubRenderSlot>,
): Array<[string, boolean, boolean, string | undefined]> {
  return renderSlot.mock.calls
    .filter(call => call[0] === 'settings.models.provider-card')
    .map(call => [
      (call[1] as { provider: { provider: string } }).provider.provider,
      (call[1] as { configured: boolean }).configured,
      (call[1] as { keyConfigured: boolean }).keyConfigured,
      call[2]?.entryKey,
    ])
}

async function mountFace(scripted: ReturnType<typeof scriptedFace>) {
  const { face, update, mutate, set, unset } = scripted
  const ctx = ctxWith(face)
  const mirror = new SettingsDescribeMirror(ctx)
  const controller = new ModelsSettingsStore(ctx, settingsSchema, mirror)
  await controller.load()
  const renderSlot = stubRenderSlot()
  const injected: ModelsSectionProps = {
    controller,
    useSnapshot: bindSnapshotSelector(controller.store),
    operations: operationsWith(face),
    schema: settingsSchema,
    t,
    renderSlot: renderSlot as unknown as ModelsSectionProps['renderSlot'],
  }
  const view = render(<ModelsSection {...injected} />)
  return { view, ctx, face, update, mutate, set, unset, controller, mirror, renderSlot }
}

async function mountSection(overrides: Parameters<typeof scriptedFace>[0] = {}) {
  return mountFace(scriptedFace(overrides))
}

/**
 * Mount for a user who cannot reach any provider yet: no credential is stored
 * anywhere, so the whole-section DeepSeek route owns the first-run setup card.
 */
async function mountFirstRun(overrides: Parameters<typeof scriptedFace>[0] = {}) {
  const scripted = scriptedFace(overrides)
  scripted.face.credentials.describe.mockImplementation((refs: string[]) =>
    Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, { configured: false, writable: true }])),
    )))
  return mountFace(scripted)
}

/**
 * Mount and open the DeepSeek editor. The shared fixture already has a usable
 * openai route, so DeepSeek is an ordinary row whose card opens through Edit
 * rather than by itself.
 */
async function mountDeepSeekCard(overrides: Parameters<typeof scriptedFace>[0] = {}) {
  const mounted = await mountSection(overrides)
  fireEvent.click(screen.getByRole('button', { name: deepSeekCopy(en.editProvider) }))
  return mounted
}

/**
 * The scripted page with two pi-ai provider rows beside the dict's routes, each a settings namespace of its own:
 * `team-gateway`, which a layer after the profile adds, and `bundle-gateway`, which a bundle supplies.
 * @param team - namespace that the directory names for `team-gateway`.
 */
async function withProviderRows(scripted = scriptedFace(), team = 'hub-team') {
  const view = (ns: string, base: Record<string, JsonValue>, value: Record<string, JsonValue>): SettingsNamespaceView => ({
    ns, schema: JSON.parse(JSON.stringify(PiAiProfile.toJSON())) as JsonValue, value, base, user: {},
    autoGenerate: false, applies: 'live', secrets: [], revision: 0,
  })
  const gateway = (displayName: string, baseURL: string): Record<string, JsonValue> =>
    ({ displayName, apiKeyEnv: 'TEAM_KEY', api: 'anthropic-messages', baseURL })
  const namespaces = [
    ...wireNamespaces(),
    // Neither the bundles nor the profile patch configure a row that a later layer adds.
    view('hub-team', {}, gateway('Team Gateway', 'https://hub.example/v1')),
    view('hub-team-2', {}, gateway('Team Gateway 2', 'https://hub-2.example/v1')),
    view('bundle-team', gateway('Bundle Gateway', 'https://bundle.example/v1'), gateway('Bundle Gateway', 'https://bundle.example/v1')),
  ]
  scripted.face.settings.describe.mockResolvedValue(remoteOk({ writable: true, hasDocument: false, namespaces }))
  const directory = await scripted.face.llm.listConfigurableProviders()
  scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
    // A second call moves `team-gateway` to another row instead of listing the route twice.
    ...directory.value.filter(entry => entry.provider !== 'team-gateway' && entry.provider !== 'bundle-gateway'),
    { provider: 'team-gateway', displayName: 'Team Gateway', settingsNs: team, settingsPath: [], declared: true },
    { provider: 'bundle-gateway', displayName: 'Bundle Gateway', settingsNs: 'bundle-team', settingsPath: [], declared: true },
  ]))
  return scripted
}

const TEAM_TARGET = { provider: 'team-gateway', displayName: 'Team Gateway' }
const BUNDLE_TARGET = { provider: 'bundle-gateway', displayName: 'Bundle Gateway' }

describe('Auxiliary models', () => {
  const flash = {
    id: 'deepseek-flash', name: 'Flash', reasoning: { efforts: [{ id: 'low', name: 'Low' }] },
  }
  const chat = { provider: 'another', model: 'custom/1' }
  const options: ModelCatalog = {
    default: chat, auxiliaryAutomatic: { provider: 'deepseek-official', model: flash.id }, failures: [], routableProviders: ['deepseek-official', 'another'],
    groups: [
      { id: 'deepseek-official', name: 'DeepSeek', models: [flash] },
      { id: 'another', name: 'Another', models: [
        { id: chat.model, name: 'Custom', reasoning: { efforts: [{ id: 'high', name: 'High' }] } },
      ] },
    ],
    auxiliarySlots: [
      { id: 'title', settingsNs: 'auxiliary-model-title', label: { en: 'Title', es: 'Título' }, defaultModel: 'auxiliary', defaultEffort: 'inherit' },
      { id: 'review', rowId: 'review-engine', settingsNs: 'auxiliary-model-review', label: 'Review', defaultModel: 'primary', defaultEffort: 'inherit' },
    ],
  }
  const row = (value: JsonValue, revision = 1, ns = 'auxiliary-model'): SettingsNamespaceView => ({
    ns, value, revision, schema: {}, applies: 'live', autoGenerate: false, secrets: [],
  })
  const titleRow = (value: JsonValue = {}, revision = 1) => row(value, revision, 'auxiliary-model-title')
  const reviewRow = (value: JsonValue = {}, revision = 10) => row(value, revision, 'auxiliary-model-review')
  const field = (label: string) => screen.getByRole<HTMLButtonElement>('button', { name: label })
  const change = (label: string, name: string | RegExp) => {
    fireEvent.click(field(label))
    fireEvent.click(screen.getByRole('menuitem', { name }))
  }

  async function mount(
    value: JsonValue,
    catalog = vi.fn(async (): Promise<RemoteResult<ModelCatalog>> => remoteOk(options)),
    titleSetting = titleRow(),
  ) {
    const mutate = vi.fn()
    const scripted = scriptedFace({ mutate })
    const ctx = ctxWith(scripted.face)
    ctx.provide('locale', new LocaleRuntime(ctx))
    Object.assign(ctx.remote.models, { catalog })
    scripted.face.settings.describe.mockResolvedValue(remoteOk({
      writable: true, hasDocument: false, namespaces: [row(value), titleSetting, reviewRow(), row({}, 1, 'auxiliary-model-dormant')],
    }))
    const page = await mountFace(scripted)
    const source = createSnapshotStore<ReturnType<ModelDirectoryResolver['catalogState']['getSnapshot']>>({
      value: options, status: 'ready', error: null,
    })
    const props = {
      ...auxiliaryActions(page.controller, operationsWith(scripted.face)), t, reload: () => page.controller.reloadAuxiliary(),
      useSettings: bindSnapshotSelector(page.mirror),
      useCatalog: bindSnapshotSelector(source),
    }
    const subject: PluginsSubject = { kind: 'bundle', pkg: {
      name: 'review', installed: true, enabled: true, official: true, availability: 'profile',
      rows: [{ rowId: 'review-engine', moduleName: 'review', enabled: true }],
    } }
    const title = render(<PluginModels {...props} view="page" taskId="title" />)
    const bundle = render(<PluginModels {...props} subject={subject} />)
    return { ...page, mutate, title, bundle, source, subject, props }
  }

  it('keeps the default in Models and shows only the active tasks of the selected plugin', async () => {
    const { view, bundle, title, props, subject, source } = await mount({})
    expect(within(view.container).getAllByRole('button', { expanded: false })).toHaveLength(2)
    expect(within(bundle.container).getAllByRole('button', { expanded: false })).toHaveLength(2)
    expect(within(title.container).getAllByRole('button', { expanded: false })).toHaveLength(2)
    expect(within(bundle.container).getByLabelText('Review')).toBeTruthy()
    expect(within(title.container).getByLabelText('Title')).toBeTruthy()
    title.rerender(<PluginModels {...props} view="summary" taskId="title" />)
    expect(title.container.textContent).toBe(en.taskModelSummary)
    bundle.rerender(<PluginModels {...props} subject={{ ...subject, pkg: { ...subject.pkg, enabled: false } }} />)
    expect(bundle.container.textContent).toBe('')
    bundle.rerender(<PluginModels {...props} subject={{ ...subject, pkg: { ...subject.pkg, rows: [] } }} />)
    expect(bundle.container.textContent).toBe('')
    act(() => { source.set({ value: null, status: 'loading', error: null }) })
    expect(bundle.container.textContent).toBe('')
  })

  it('closes the menu without clearing the reasoning level when the selected model is chosen again', async () => {
    const { mutate } = await mount({}, undefined, titleRow({ model: 'primary', reasoningEffort: 'high' }))
    change('Title', en.auxiliaryPrimary)
    expect(field('Title').getAttribute('aria-expanded')).toBe('false')
    expect(field('Title · Reasoning levels').value).toBe('high')
    expect(mutate).not.toHaveBeenCalled()
  })

  it('keeps an open model menu closed after a catalog refresh disables the picker', async () => {
    const { source } = await mount({})
    fireEvent.click(field('Review'))
    expect(screen.getByRole('menu')).toBeTruthy()
    act(() => { source.set({ status: 'loading', value: options, error: null }) })
    expect(field('Review').disabled).toBe(true)
    expect(screen.queryByRole('menu')).toBeNull()
    act(() => { source.set({ status: 'ready', value: options, error: null }) })
    expect(field('Review').disabled).toBe(false)
    expect(field('Review').getAttribute('aria-expanded')).toBe('false')
  })

  it('uses each declared policy, joins effort options by model and clears the old level on a model change', async () => {
    const { mutate } = await mount({ model: 'automatic', reasoningEffort: 'low' })
    expect(field(en.auxiliaryDefaultModel).value).toBe('automatic')
    expect(field('Title').value).toBe('auxiliary')
    expect(field('Review').value).toBe('primary')
    expect(field('Review').textContent).toBe('Use primary model')
    expect(field('Title').closest('section')?.querySelector('[role="status"]')).toBeNull()
    expect(field('Title · Reasoning levels').textContent).toBe('Default (Low)')
    expect(screen.queryByText('dormant')).toBeNull()
    mutate.mockResolvedValueOnce(remoteOk(reviewRow({ reasoningEffort: 'high' }, 11)))
    change('Review · Reasoning levels', 'High')
    await waitFor(() => { expect(field('Review · Reasoning levels').value).toBe('high') })
    await waitFor(() => { expect(field('Review').disabled).toBe(false) })
    expect(mutate).toHaveBeenCalledWith('auxiliary-model-review', [
      { op: 'set', path: ['reasoningEffort'], value: 'high' },
    ], 10)
    mutate.mockResolvedValueOnce(remoteOk(reviewRow({ model: chat }, 12)))
    change('Review', 'Custom · Another')
    await waitFor(() => { expect(field('Review · Reasoning levels').value).toBe('') })
    expect(mutate).toHaveBeenLastCalledWith('auxiliary-model-review', [
      { op: 'set', path: ['model'], value: chat },
      { op: 'unset', path: ['reasoningEffort'] },
    ], 11)
    mutate.mockResolvedValueOnce(remoteOk(row({ model: chat }, 2)))
    change(en.auxiliaryDefaultModel, 'Custom · Another')
    await waitFor(() => { expect(field(en.auxiliaryDefaultModel).value).toBe(JSON.stringify([chat.provider, chat.model])) })
    expect(mutate).toHaveBeenLastCalledWith('auxiliary-model', [
      { op: 'set', path: ['model'], value: chat }, { op: 'unset', path: ['reasoningEffort'] },
    ], 1)
    fireEvent.click(field('Title · Reasoning levels'))
    expect(screen.getByRole('menuitem', { name: 'High' })).toBeTruthy()
    fireEvent.click(field('Title · Reasoning levels'))
    mutate.mockResolvedValueOnce(remoteOk(row({ model: 'automatic' }, 3)))
    change(en.auxiliaryDefaultModel, /^Automatic/)
    await waitFor(() => { expect(field(en.auxiliaryDefaultModel).value).toBe('automatic') })
    expect(mutate).toHaveBeenLastCalledWith('auxiliary-model', [
      { op: 'set', path: ['model'], value: 'automatic' }, { op: 'unset', path: ['reasoningEffort'] },
    ], 2)
  })

  it('uses the default primary model only when the Host preview falls back to it', async () => {
    const { source } = await mount({})
    const available = () => {
      const trigger = field('Title · Reasoning levels')
      fireEvent.click(trigger)
      const menu = within(screen.getByRole('menu'))
      expect(menu.getByText(en.modelReasoning).getAttribute('role')).toBe('presentation')
      const labels = menu.getAllByRole('menuitem').map(item => item.textContent)
      fireEvent.click(trigger)
      return labels
    }
    const swapped = { provider: 'local', model: 'small' }
    act(() => { source.set({ status: 'ready', error: null, value: {
      ...options, auxiliaryAutomatic: swapped, groups: [...options.groups, {
        id: 'local', name: 'Local', models: [{ id: 'small', name: 'Small', reasoning: { efforts: [{ id: 'off', name: 'Off' }] } }],
      }],
    } }) })
    expect(available()).toEqual(['Default', 'Off'])
    act(() => { source.set({ status: 'ready', error: null, value: { ...options, auxiliaryAutomatic: 'primary' } }) })
    expect(available()).toEqual(['Default', 'High'])
    act(() => { source.set({ status: 'ready', error: null, value: { ...options, auxiliaryAutomatic: null } }) })
    expect(field('Title · Reasoning levels').disabled).toBe(true)
    expect(field('Review · Reasoning levels').disabled).toBe(false)
  })

  it('shows the lowest level on a low-cost task while accepting explicit overrides and clearing them', async () => {
    const { source, mutate } = await mount({ model: 'automatic', reasoningEffort: 'high' })
    act(() => { source.set({ status: 'ready', error: null, value: {
      ...options, auxiliarySlots: options.auxiliarySlots!.map(task => ({ ...task, defaultEffort: 'lowest' })),
      groups: [{ id: 'deepseek-official', name: 'DeepSeek', models: [
        { ...flash, reasoning: { defaultEffort: 'high', efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }] } },
      ] }],
    } }) })
    const label = 'Title · Reasoning levels'
    expect(field(label).textContent).toBe('Default (Off)')
    mutate.mockResolvedValueOnce(remoteOk(titleRow({ reasoningEffort: 'high' }, 2)))
    change(label, 'High')
    await waitFor(() => { expect(field(label).textContent).toBe('High') })
    mutate.mockResolvedValueOnce(remoteOk(titleRow({}, 3)))
    change(label, 'Default (Off)')
    await waitFor(() => { expect(field(label).textContent).toBe('Default (Off)') })
    expect(mutate).toHaveBeenLastCalledWith('auxiliary-model-title', [{ op: 'unset', path: ['reasoningEffort'] }], 2)
  })

  it('shows the selected effort during a save and restores the confirmed value on refusal', async () => {
    const { mutate, mirror } = await mount({})
    const pending = Promise.withResolvers<RemoteResult<SettingsNamespaceView>>()
    mutate.mockReturnValueOnce(pending.promise)
    const label = 'Review · Reasoning levels'
    change(label, 'High')
    expect(field(label).value).toBe('high')
    expect(field(label).disabled).toBe(true)
    expect(screen.getByText(en.applying).getAttribute('role')).toBe('status')
    expect(mirror.namespace('auxiliary-model-review')).toEqual(reviewRow())
    pending.resolve(remoteFail('locked by overlay', 'settings/rejected'))
    expect(await screen.findByText('locked by overlay')).toBeTruthy()
    expect(field(label).value).toBe('')
    expect(field(label).disabled).toBe(false)
  })

  it('saves two task rows independently while an earlier edit is pending', async () => {
    const { mutate, mirror, source, title } = await mount({})
    const first = Promise.withResolvers<ReturnType<typeof remoteOk<SettingsNamespaceView>>>()
    mutate.mockReturnValueOnce(first.promise).mockResolvedValueOnce(remoteOk(reviewRow({ model: 'auxiliary' }, 11)))
    change('Title', 'Use primary model')
    expect(field('Title').disabled).toBe(true)
    expect(field('Title').value).toBe('primary')
    expect(mirror.namespace('auxiliary-model-title')).toEqual(titleRow())
    change('Review', 'Use auxiliary model')
    await waitFor(() => { expect(field('Review').value).toBe('auxiliary') })
    expect(mutate).toHaveBeenNthCalledWith(1, 'auxiliary-model-title', [
      { op: 'set', path: ['model'], value: 'primary' }, { op: 'unset', path: ['reasoningEffort'] },
    ], 1)
    expect(mutate).toHaveBeenNthCalledWith(2, 'auxiliary-model-review', [
      { op: 'set', path: ['model'], value: 'auxiliary' }, { op: 'unset', path: ['reasoningEffort'] },
    ], 10)
    const panel = within(title.container)
    const status = panel.getByRole('status')
    act(() => { source.set({ status: 'loading', value: options, error: null }) })
    expect(status.textContent).toBe(en.applying)
    expect(panel.getByRole('status')).toBe(status)
    first.resolve(remoteOk(titleRow({ model: 'primary' }, 2)))
    await waitFor(() => { expect(panel.queryByRole('status')).toBeNull() })
    expect(field('Title').disabled).toBe(true)
    expect(field('Title').getAttribute('aria-busy')).toBe('true')
    act(() => { source.set({ status: 'ready', value: options, error: null }) })
    await waitFor(() => { expect(field('Title').disabled).toBe(false) })
    expect(field('Title').value).toBe('primary')
    expect(mirror.namespace('auxiliary-model-review')?.revision).toBe(11)
    expect(mirror.namespace('auxiliary-model')?.revision).toBe(1)
  })

  it('changes only the shared effort and reflects it in tasks that inherit it', async () => {
    const { mutate, mirror } = await mount({})
    const value = { model: 'automatic', reasoningEffort: 'low' }
    mutate.mockResolvedValueOnce(remoteOk(row(value, 2)))
    change(`${en.auxiliaryDefaultModel} · Reasoning levels`, 'Low')
    await waitFor(() => { expect(field('Title · Reasoning levels').textContent).toBe('Default (Low)') })
    expect(mutate).toHaveBeenCalledExactlyOnceWith('auxiliary-model', [{ op: 'set', path: ['reasoningEffort'], value: 'low' }], 1)
    expect(mirror.namespace('auxiliary-model-title')).toEqual(titleRow())
    expect(mirror.namespace('auxiliary-model-review')).toEqual(reviewRow())
  })

  it('keeps a conflict local to one task when a bundle has two independently writable rows', async () => {
    const { source, bundle, mutate, mirror } = await mount({})
    act(() => { source.set({ status: 'ready', error: null, value: { ...options, auxiliarySlots: [
      ...options.auxiliarySlots ?? [],
      { id: 'caption', settingsNs: 'auxiliary-model-dormant', rowId: 'review-engine', label: 'Caption', defaultModel: 'auxiliary', defaultEffort: 'inherit' },
    ] } }) })
    const first = Promise.withResolvers<RemoteResult<SettingsNamespaceView>>()
    mutate.mockReturnValueOnce(first.promise).mockResolvedValueOnce(remoteOk(row({ model: 'primary' }, 2, 'auxiliary-model-dormant')))
    change('Review', 'Use auxiliary model')
    expect(field('Review').disabled).toBe(true)
    expect(field('Caption').disabled).toBe(false)
    change('Caption', 'Use primary model')
    await waitFor(() => { expect(field('Caption').value).toBe('primary') })
    expect(mutate).toHaveBeenLastCalledWith('auxiliary-model-dormant', [
      { op: 'set', path: ['model'], value: 'primary' }, { op: 'unset', path: ['reasoningEffort'] },
    ], 1)
    first.resolve(remoteFail('stale revision', 'settings/conflict'))
    const panel = within(bundle.container)
    expect((await panel.findByRole('alert')).textContent).toContain(`Review · ${en.auxiliaryConflict}`)
    act(() => { mirror.acceptView(row({}, 20, 'auxiliary-model-dormant')) })
    expect(field('Review').disabled).toBe(true)
    expect(field('Caption').disabled).toBe(false)
  })

  it('saves a plugin preference without opening Models or querying the credential directory', async () => {
    const scripted = scriptedFace({ mutate: vi.fn(async () => remoteOk(titleRow({ model: 'primary' }, 2))) })
    const ctx = ctxWith(scripted.face)
    const mirror = new SettingsDescribeMirror(ctx)
    const controller = new ModelsSettingsStore(ctx, settingsSchema, mirror)
    const actions = auxiliaryActions(controller, operationsWith(scripted.face))
    const saved = await actions.save(titleRow(), [
      { op: 'set', path: ['model'], value: 'primary' }, { op: 'unset', path: ['reasoningEffort'] },
    ])
    expect(saved.kind).toBe('written')
    expect(scripted.face.credentials.describe).not.toHaveBeenCalled()
    expect(controller.store.getSnapshot().status).toBe('idle')
  })

  it('keeps unavailable choices visible and restores the confirmed choice after failed saves', async () => {
    const model = { provider: 'old', model: 'gone' }
    const { mutate } = await mount({}, undefined, titleRow({ model, reasoningEffort: 'low' }))
    expect(field('Title').textContent).toContain('old/gone')
    expect(field('Title · Reasoning levels').textContent).toContain('Unavailable')
    mutate.mockResolvedValueOnce(remoteFail('locked by overlay', 'settings/rejected'))
    change('Title · Reasoning levels', /^Default/)
    expect(await screen.findByText('locked by overlay')).toBeTruthy()
    expect(mutate).toHaveBeenCalledWith('auxiliary-model-title', [{ op: 'unset', path: ['reasoningEffort'] }], 1)
    expect(field('Title · Reasoning levels').value).toBe('low')
    mutate.mockRejectedValueOnce(new Error('connection lost'))
    change('Title', 'Use auxiliary model')
    expect(await screen.findByText(en.auxiliaryUnconfirmed)).toBeTruthy()
    expect(field('Title').value).toBe(JSON.stringify([model.provider, model.model]))
  })

  it('shows an effort name verbatim in the inherited label', async () => {
    const { source } = await mount({ model: 'automatic', reasoningEffort: 'low' })
    act(() => { source.update((state) => {
      state.value = { ...options, groups: [{ id: 'deepseek-official', name: 'DeepSeek', models: [
        { ...flash, reasoning: { efforts: [{ id: 'low', name: 'Low $&' }] } },
      ] }] }
    }) })
    expect(field('Title · Reasoning levels').textContent).toBe('Default (Low $&)')
  })

  it.each(['settings/conflict', 'gateway/internal'] as const)('unlocks after a newer confirmed revision following %s', async (code) => {
    const { mutate, title, mirror } = await mount({})
    const panel = within(title.container)
    mutate.mockResolvedValueOnce(remoteFail('internal diagnostic', code))
    change('Title', 'Use primary model')
    const alert = await panel.findByRole('alert')
    expect(field('Title').disabled).toBe(true)
    act(() => {
      mirror.acceptView(row({ model: chat }, 2))
      mirror.acceptView(reviewRow({ model: 'auxiliary' }, 11))
    })
    expect(field('Title').disabled).toBe(true)
    expect(field('Review').disabled).toBe(false)
    act(() => { mirror.acceptView(titleRow({ model: chat }, 2)) })
    expect(field('Title').disabled).toBe(false)
    expect(panel.queryByRole('alert')).toBeNull()
    expect(alert.textContent).not.toContain('internal diagnostic')
  })

  it('marks the inherited effort unavailable when the auxiliary model cannot use it', async () => {
    await mount({ model: 'automatic', reasoningEffort: 'high' })
    expect(field('Title · Reasoning levels').textContent).toBe('Unavailable · high')
    expect(field('Review · Reasoning levels').textContent).toBe('Default')
  })

  it.each(['conflict', 'lost response', 'gateway error'])('revalidates the Host revision after a %s without an invalidation event', async (reason) => {
    const catalog = vi.fn(async (): Promise<RemoteResult<ModelCatalog>> => remoteOk(options))
    const { mutate, face, title } = await mount({}, catalog)
    const panel = within(title.container)
    if (reason === 'conflict') mutate.mockResolvedValueOnce(remoteFail('revision changed', 'settings/conflict'))
    else if (reason === 'gateway error') mutate.mockResolvedValueOnce(remoteFail('connection lost', 'gateway/internal'))
    else mutate.mockRejectedValueOnce(new Error('disconnected'))
    change('Title', 'Use primary model')
    const alert = await panel.findByRole('alert')
    expect(alert.textContent).toContain(reason === 'conflict' ? en.auxiliaryConflict : en.auxiliaryUnconfirmed)
    expect(field('Title').disabled).toBe(true)
    const retry = () => fireEvent.click(panel.getByRole('button', { name: en.retry }))
    face.settings.describe.mockRejectedValueOnce(new Error('offline'))
    retry()
    await waitFor(() => { expect(panel.getByRole('alert').textContent).toContain(en.auxiliarySettingsFailed) })
    expect(panel.queryByRole('button', { expanded: false })).toBeNull()
    catalog.mockRejectedValueOnce(new Error('disconnected'))
    retry()
    expect(await panel.findByText(en.auxiliaryUnconfirmed)).toBeTruthy()
    face.settings.describe.mockResolvedValueOnce(remoteOk({
      writable: true, hasDocument: false, namespaces: [row({}), titleRow({ model: 'primary' }, 7), reviewRow()],
    }))
    retry()
    await waitFor(() => { expect(field('Title').disabled).toBe(false) })
    expect(panel.queryByRole('alert')).toBeNull()
    expect(field('Title').value).toBe('primary')
    expect(mutate).toHaveBeenCalledTimes(1)
    mutate.mockResolvedValueOnce(remoteOk(titleRow({ model: 'auxiliary' }, 8)))
    change('Title', 'Use auxiliary model')
    await waitFor(() => { expect(field('Title').value).toBe('auxiliary') })
    expect(mutate).toHaveBeenLastCalledWith('auxiliary-model-title', [
      { op: 'set', path: ['model'], value: 'auxiliary' }, { op: 'unset', path: ['reasoningEffort'] },
    ], 7)
  })

  it('keeps a newer preference and hides all rows when the service goes away before a catalog refresh', async () => {
    const catalog = vi.fn(async (): Promise<RemoteResult<ModelCatalog>> => remoteOk(options))
    const { mutate, mirror, controller } = await mount({}, catalog)
    const response = Promise.withResolvers<ReturnType<typeof remoteOk<SettingsNamespaceView>>>()
    mutate.mockReturnValueOnce(response.promise)
    change('Title', 'Use primary model')
    expect(field('Title').disabled).toBe(true)
    act(() => { mirror.acceptView(titleRow({ model: chat }, 3)) })
    expect(field('Title').value).toBe(JSON.stringify([chat.provider, chat.model]))
    response.resolve(remoteOk(titleRow({ model: 'primary' }, 2)))
    await waitFor(() => { expect(field('Title').disabled).toBe(false) })
    expect(field('Title').value).toBe(JSON.stringify([chat.provider, chat.model]))
    const { auxiliarySlots: _inactive, ...withoutService } = options
    catalog.mockResolvedValueOnce(remoteOk(withoutService))
    await act(() => controller.load())
    expect(screen.queryByRole('region', { name: en.auxiliaryModels })).toBeNull()
  })

  it('retries an unavailable catalog and reports partial discovery without skipping a failed automatic candidate', async () => {
    const catalog = vi.fn(async (): Promise<RemoteResult<ModelCatalog>> => remoteOk({
      ...options, auxiliaryAutomatic: null, failures: [{ id: 'deepseek-account', name: 'Account', message: 'offline' }],
    })).mockResolvedValueOnce(remoteFail('network', 'gateway/internal'))
    const { source } = await mount({}, catalog)
    act(() => { source.update((state) => { state.value = { ...options, auxiliaryAutomatic: null, failures: [{ id: 'deepseek-account', name: 'Account', message: 'offline' }] } }) })
    const error = screen.getByRole('alert')
    expect(error.textContent).toContain('network')
    fireEvent.click(within(error).getByRole('button', { name: en.retry }))
    await waitFor(() => { expect(screen.getAllByText(/Some models are unavailable.*Account/)).toHaveLength(3) })
    expect(field('Title · Reasoning levels').disabled).toBe(true)
    expect(field('Review · Reasoning levels').disabled).toBe(false)
  })
})

describe('ModelsSection', () => {
  it('lays out a pi-ai provider row as a pi-ai route with the config it runs with, and offers no removal', async () => {
    const { controller, mutate } = await mountFace(await withProviderRows())
    const rows = new Map(controller.store.getSnapshot().rows.map(row => [row.entry.provider, row]))
    expect(rows.get('team-gateway')).toMatchObject({ configured: true, removable: false, adapterNs: 'llm-pi-ai', apiKeyEnv: 'TEAM_KEY' })
    expect(rows.get('bundle-gateway')).toMatchObject({ configured: true, removable: false, adapterNs: 'llm-pi-ai' })
    expect(screen.queryByRole('button', { name: providerCopy(en.removeProvider, TEAM_TARGET) })).toBeNull()

    const edit = screen.getByRole('button', { name: providerCopy(en.editProvider, TEAM_TARGET) })
    // The open row drops its Edit button, so the row is found before the click.
    const card = edit.closest('li')!
    fireEvent.click(edit)
    fireEvent.click(within(card).getByText(en.customized))
    // The profile's own layers say nothing about a row that a later layer adds, so a cleared field returns to the
    // running value; the protocols offered are the ones of the row's own form.
    const url = within(card).getByLabelText<HTMLInputElement>(en.baseUrl)
    expect([url.value, url.placeholder, url.disabled]).toEqual(['', 'https://hub.example/v1', false])
    expect(within(card).getByLabelText<HTMLInputElement>(en.customDisplayName).placeholder).toBe('Team Gateway')
    const protocol = within(card).getByLabelText<HTMLSelectElement>(en.customApi)
    expect([...protocol.options].map(option => option.value)).toEqual(['openai-completions', 'openai-responses', 'anthropic-messages'])
    expect(protocol.value).toBe('anthropic-messages')
    expect(mutate).not.toHaveBeenCalled()
  })

  it('stores a key typed for a pi-ai provider row under the reference the row names, without a settings write', async () => {
    const { mutate, set } = await mountFace(await withProviderRows())
    const edit = screen.getByRole('button', { name: providerCopy(en.editProvider, TEAM_TARGET) })
    // The open row drops its Edit button, so the row is found before the click.
    const card = edit.closest('li')!
    fireEvent.click(edit)
    fireEvent.change(within(card).getByLabelText<HTMLInputElement>(en.keyInput), { target: { value: 'sk-team' } })
    fireEvent.click(within(card).getByText(en.apply))
    await waitFor(() => { expect(set).toHaveBeenCalledWith('TEAM_KEY', 'sk-team') })
    expect(mutate).not.toHaveBeenCalled()
  })

  it('writes an edited field of a pi-ai provider row at the root of the row\'s own namespace', async () => {
    const { mutate } = await mountFace(await withProviderRows())
    expect(screen.queryByRole('button', { name: providerCopy(en.removeProvider, BUNDLE_TARGET) })).toBeNull()
    const edit = screen.getByRole('button', { name: providerCopy(en.editProvider, BUNDLE_TARGET) })
    // The open row drops its Edit button, so the row is found before the click.
    const card = edit.closest('li')!
    fireEvent.click(edit)
    fireEvent.click(within(card).getByText(en.customized))
    const url = within(card).getByLabelText<HTMLInputElement>(en.baseUrl)
    // A bundle's row keeps the composed base as the layer a cleared field returns to.
    expect([url.value, url.placeholder]).toEqual(['', 'https://bundle.example/v1'])
    fireEvent.change(url, { target: { value: 'https://bundle.example/v2' } })
    fireEvent.click(within(card).getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    // The row's whole config section is the profile, so the field is addressed at the root of the row's namespace.
    expect(mutate.mock.calls[0]).toEqual(['bundle-team', [{ op: 'set', path: ['baseURL'], value: 'https://bundle.example/v2' }], 0])
  })

  it('starts a fresh draft when another provider row begins to serve the route being edited', async () => {
    const scripted = await withProviderRows()
    const { controller } = await mountFace(scripted)
    // The open row drops its Edit button, so the row is found before the click; the refresh keeps the row's element.
    const edit = screen.getByRole('button', { name: providerCopy(en.editProvider, TEAM_TARGET) })
    const card = within(edit.closest('li')!)
    fireEvent.click(edit)
    fireEvent.click(card.getByText(en.customized))
    const url = (): HTMLInputElement => card.getByLabelText<HTMLInputElement>(en.baseUrl)
    fireEvent.change(url(), { target: { value: 'https://typed.example/v1' } })
    expect(url().value).toBe('https://typed.example/v1')

    // The same route is now served by another row: a draft typed against the first row's config must not be
    // written into the second row's namespace.
    await withProviderRows(scripted, 'hub-team-2')
    await act(async () => { await controller.load() })
    fireEvent.click(card.getByText(en.customized))
    expect([url().value, url().placeholder]).toEqual(['', 'https://hub-2.example/v1'])
  })

  it('waits for the current snapshot when a setup surface remounts during refresh', async () => {
    const { view, controller, face, mirror, mutate } = await mountFirstRun()
    view.unmount()
    const before = controller.store.getSnapshot().namespaces.get('llm-deepseek')!
    mirror.acceptView({
      ...before,
      value: { apiKeyEnv: 'DEEPSEEK_API_KEY', baseURL: 'https://current.example', models: DEFAULT_DEEPSEEK_MODELS },
      user: { baseURL: 'https://current.example' },
      revision: 1,
    })
    const read = Promise.withResolvers<RemoteResult<Record<string, CredentialInfo>>>()
    const started = Promise.withResolvers<undefined>()
    face.credentials.describe.mockImplementationOnce(() => { started.resolve(undefined); return read.promise })
    let refreshing: Promise<void> | undefined
    try {
      await act(async () => { refreshing = controller.load(); await started.promise })
      expect(controller.store.getSnapshot().namespaces.get('llm-deepseek')?.revision).toBe(0)
      render(<ModelsSection
        controller={controller}
        useSnapshot={bindSnapshotSelector(controller.store)}
        operations={operationsWith(face)}
        schema={settingsSchema}
        t={t}
        renderSlot={() => null}
      />)
      expect(screen.getByRole('heading', { name: en.title })).toBeTruthy()
      expect(screen.queryByLabelText(en.keyInput)).toBeNull()
      expect(screen.queryByRole('button', { name: en.add })).toBeNull()
    } finally {
      await act(async () => { read.resolve(remoteOk({})); await refreshing })
    }
    await screen.findByLabelText(en.keyInput)
    fireEvent.click(screen.getByText(en.customized))
    const url = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    expect(url.value).toBe('https://current.example')
    fireEvent.change(url, { target: { value: 'https://next.example' } })
    fireEvent.click(screen.getByRole('button', { name: en.apply }))
    await waitFor(() => { expect(mutate).toHaveBeenCalledWith(
      'llm-deepseek', [{ op: 'set', path: ['baseURL'], value: 'https://next.example' }], 1,
    ) })
    await screen.findByRole('status')
  })

  it('waits for the current snapshot before remounting setup after a failed page load', async () => {
    const { controller, face, mirror, mutate } = await mountFirstRun()
    const oldKey = screen.getByLabelText<HTMLInputElement>(en.keyInput)
    fireEvent.change(oldKey, { target: { value: 'sk-discarded-on-error' } })
    face.llm.listProviders.mockResolvedValueOnce(remoteFail('directory unavailable', 'gateway/internal'))
    await act(async () => { await controller.load() })
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    expect(screen.getByText(`${en.loadFailed}: directory unavailable`)).toBeTruthy()
    const before = controller.store.getSnapshot().namespaces.get('llm-deepseek')!
    mirror.acceptView({
      ...before,
      value: { apiKeyEnv: 'DEEPSEEK_API_KEY', baseURL: 'https://recovered.example', models: DEFAULT_DEEPSEEK_MODELS },
      user: { baseURL: 'https://recovered.example' },
      revision: 2,
    })
    const read = Promise.withResolvers<RemoteResult<Record<string, CredentialInfo>>>()
    const started = Promise.withResolvers<undefined>()
    const describe = face.credentials.describe.getMockImplementation()!
    face.credentials.describe.mockImplementation((refs) => {
      if (refs.length > 1) { started.resolve(undefined); return read.promise }
      return describe(refs)
    })
    const load = vi.spyOn(controller, 'load')
    try {
      fireEvent.click(screen.getByRole('button', { name: en.retry }))
      await act(async () => { await started.promise })
      expect(load).toHaveBeenCalledOnce()
      expect(controller.store.getSnapshot()).toMatchObject({ status: 'loading' })
      expect(controller.store.getSnapshot().namespaces.get('llm-deepseek')?.revision).toBe(0)
      expect(screen.getByRole('heading', { name: en.title })).toBeTruthy()
      expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    } finally {
      await act(async () => { read.resolve(remoteOk({})); await load.mock.results[0]?.value })
      load.mockRestore()
    }
    const key = await screen.findByLabelText<HTMLInputElement>(en.keyInput)
    expect(key).not.toBe(oldKey)
    expect(key.value).toBe('')
    fireEvent.click(screen.getByText(en.customized))
    const url = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    expect(url.value).toBe('https://recovered.example')
    fireEvent.change(url, { target: { value: 'https://after-retry.example' } })
    fireEvent.click(screen.getByRole('button', { name: en.apply }))
    await waitFor(() => { expect(mutate).toHaveBeenCalledWith(
      'llm-deepseek', [{ op: 'set', path: ['baseURL'], value: 'https://after-retry.example' }], 2,
    ) })
    await screen.findByRole('status')
  })

  it('preserves a mounted setup draft while its current refresh is pending', async () => {
    const { controller, face } = await mountFirstRun()
    const key = screen.getByLabelText<HTMLInputElement>(en.keyInput)
    fireEvent.change(key, { target: { value: 'sk-unsaved-setup-draft' } })
    const read = Promise.withResolvers<RemoteResult<Record<string, CredentialInfo>>>()
    face.credentials.describe.mockImplementationOnce(() => read.promise)
    let refreshing: Promise<void> | undefined
    try {
      act(() => { refreshing = controller.load() })
      expect(screen.getByLabelText(en.keyInput)).toBe(key)
      expect(key.value).toBe('sk-unsaved-setup-draft')
    } finally {
      await act(async () => { read.resolve(remoteOk({})); await refreshing })
    }
    expect(screen.getByLabelText(en.keyInput)).toBe(key)
    expect(key.value).toBe('sk-unsaved-setup-draft')
  })

  it('checks current readiness before opening an editor and preserves an open draft during refresh', async () => {
    const { controller } = await mountSection()
    const edit = screen.getByRole('button', { name: deepSeekCopy(en.editProvider) })
    const ready = controller.store.getSnapshot()
    const snapshot = vi.spyOn(controller.store, 'getSnapshot').mockReturnValue({ ...ready, status: 'loading' })
    try {
      fireEvent.click(edit)
      expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    } finally {
      snapshot.mockRestore()
    }
    fireEvent.click(edit)
    const key = await screen.findByLabelText(en.keyInput)
    fireEvent.change(key, { target: { value: 'sk-unsaved-draft' } })
    act(() => { controller.store.update((state) => { state.status = 'loading' }) })
    expect((key as HTMLInputElement).value).toBe('sk-unsaved-draft')
    // The open row offers no Edit, and no other row opens over the draft until the refresh lands.
    expect(screen.queryByRole('button', { name: deepSeekCopy(en.editProvider) })).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: openaiCopy(en.editProvider) }).disabled).toBe(true)
    // The card's own Cancel still dismisses it during the refresh.
    fireEvent.click(screen.getByText(en.cancel))
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: deepSeekCopy(en.editProvider) }).disabled).toBe(true)
  })

  it('checks current readiness before adding or starting removal from rendered rows', async () => {
    const { controller, mutate, unset } = await mountSection()
    const add = screen.getByRole('button', { name: en.add })
    const remove = screen.getByRole('button', { name: openaiCopy(en.removeProvider) })
    const ready = controller.store.getSnapshot()
    const snapshot = vi.spyOn(controller.store, 'getSnapshot').mockReturnValue({ ...ready, status: 'loading' })
    try {
      fireEvent.click(add)
      fireEvent.click(remove)
      expect(screen.queryByLabelText(en.provider)).toBeNull()
      expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
      expect(mutate).not.toHaveBeenCalled()
      expect(unset).not.toHaveBeenCalled()
    } finally {
      snapshot.mockRestore()
    }
    fireEvent.click(add)
    expect(screen.getByLabelText(en.provider)).toBeTruthy()
  })

  it('blocks new Add and Remove actions while a joined refresh retains an open add draft', async () => {
    const { controller, face } = await mountSection()
    const add = screen.getByRole<HTMLButtonElement>('button', { name: en.add })
    const remove = screen.getByRole<HTMLButtonElement>('button', { name: openaiCopy(en.removeProvider) })
    const read = Promise.withResolvers<RemoteResult<Record<string, CredentialInfo>>>()
    face.credentials.describe.mockImplementationOnce(() => read.promise)
    let refreshing: Promise<void> | undefined
    try {
      act(() => { refreshing = controller.load() })
      expect(add.disabled).toBe(true)
      expect(remove.disabled).toBe(true)
      expect(screen.getByText('openai')).toBeTruthy()
      fireEvent.click(add)
      fireEvent.click(remove)
      expect(screen.queryByLabelText(en.provider)).toBeNull()
      expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
    } finally {
      await act(async () => {
        read.resolve(remoteOk({ OPENAI_API_KEY: { configured: true, writable: true } }))
        await refreshing
      })
    }
    fireEvent.click(add)
    const key = await screen.findByLabelText<HTMLInputElement>(en.keyInput)
    fireEvent.change(key, { target: { value: 'sk-unsaved-add-draft' } })
    act(() => { controller.store.update((state) => { state.status = 'loading' }) })
    expect(key.value).toBe('sk-unsaved-add-draft')
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.add }).disabled).toBe(true)
  })

  it('waits for saved credential confirmation before removing its managed key', async () => {
    const configured = new Set(['DEEPSEEK_API_KEY'])
    const set = vi.fn((ref: string) => { configured.add(ref); return Promise.resolve(remoteOk(undefined)) })
    const scripted = scriptedFace({ set })
    const read = Promise.withResolvers<RemoteResult<Record<string, CredentialInfo>>>()
    const started = Promise.withResolvers<undefined>()
    let holdJoin = false
    const answer = (refs: string[]): RemoteResult<Record<string, CredentialInfo>> => remoteOk(
      Object.fromEntries(refs.map(ref => [ref, { configured: configured.has(ref), writable: true }])),
    )
    scripted.face.credentials.describe.mockImplementation((refs: string[]) => {
      if (holdJoin && refs.length > 1) { started.resolve(undefined); return read.promise }
      return Promise.resolve(answer(refs))
    })
    const { controller, unset, mutate } = await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.editProvider) }))
    const key = await screen.findByLabelText<HTMLInputElement>(en.keyInput)
    fireEvent.change(key, { target: { value: 'sk-new-managed-key' } })
    holdJoin = true
    try {
      fireEvent.click(screen.getByRole('button', { name: en.apply }))
      await act(async () => { await started.promise })
      expect(configured.has('OPENAI_API_KEY')).toBe(true)
      expect(controller.store.getSnapshot().rows.find(row => row.entry.provider === 'openai')?.credential?.configured).toBe(false)
      const remove = screen.getByRole<HTMLButtonElement>('button', { name: openaiCopy(en.removeProvider) })
      expect(remove.disabled).toBe(true)
      fireEvent.click(remove)
      expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
      holdJoin = false
      await act(async () => { read.resolve(answer(['DEEPSEEK_API_KEY', 'OPENAI_API_KEY'])) })
      await screen.findByText(openaiCopy(en.savedProvider))
      fireEvent.click(remove)
      const dialog = screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) })
      expect(dialog.textContent).toContain(openaiCopy(en.deleteDescriptionWithCredential))
      fireEvent.click(within(dialog).getByRole('button', { name: openaiCopy(en.deleteConfirm) }))
      await waitFor(() => { expect(unset).toHaveBeenCalledWith('OPENAI_API_KEY') })
      await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
      await waitFor(() => { expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull() })
    } finally {
      holdJoin = false
      await act(async () => { read.resolve(answer(['DEEPSEEK_API_KEY', 'OPENAI_API_KEY'])) })
    }
  })

  it('hides the add action when no settings namespace can open an editor', async () => {
    const scripted = scriptedFace()
    scripted.face.settings.describe.mockResolvedValue(remoteOk({ writable: true, hasDocument: false, namespaces: [] }))
    await mountFace(scripted)
    expect(screen.queryByRole('button', { name: en.add })).toBeNull()
  })

  it('offers only providers whose settings namespace can open an editor', async () => {
    const scripted = scriptedFace()
    scripted.face.settings.describe.mockResolvedValue(remoteOk({
      writable: true, hasDocument: false,
      namespaces: wireNamespaces().filter(view => view.ns !== 'llm-pi-ai'),
    }))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    // Without the pi-ai namespace nothing can be hand-declared, so the card
    // is the catalog form alone: no mode switch, no custom panel.
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('textbox', { name: en.customRoute })).toBeNull()
    expect(screen.queryByRole('option', { name: 'anthropic' })).toBeNull()
    expect(screen.getByRole('option', { name: 'Plain' })).toBeTruthy()
  })

  it('shows a catalog diagnostic while keeping the provider editable', async () => {
    const scripted = scriptedFace()
    const failure = 'llm-pi-ai: provider "openai" model "111" needs an api'
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'], error: failure },
    ]))
    await mountFace(scripted)
    expect(screen.getByRole('alert').textContent).toBe(failure)
    // The shipped dictionaries carry no guide address, so the diagnostic stands alone.
    expect(screen.queryByRole('link', { name: en.modelsGuide })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.editProvider) }))
    expect(await screen.findByRole('button', { name: en.keyReplace })).toBeTruthy()
    expect(screen.getByRole('button', { name: en.add })).toBeTruthy()
  })

  it('renders nothing before the slot injects its dependencies', () => {
    const uninjected = {} as ModelsSectionProps
    render(<ModelsSection {...uninjected} />)
    expect(document.body.textContent).toBe('')
  })

  it('shows a configuration diagnostic inside the first-run setup card', async () => {
    const scripted = scriptedFace()
    const failure = 'The provider configuration needs repair'
    scripted.face.llm.listProviders.mockResolvedValue(remoteOk([
      { id: 'deepseek-official', name: 'DeepSeek' },
    ]))
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
      { provider: 'deepseek-official', displayName: 'DeepSeek', settingsNs: 'llm-deepseek', settingsPath: [], error: failure },
    ]))
    scripted.face.credentials.describe.mockResolvedValue(remoteOk({
      DEEPSEEK_API_KEY: { configured: false, writable: true },
    }))
    await mountFace(scripted)

    const card = screen.getByRole('listitem')
    expect(within(card).getByRole('alert').textContent).toBe(failure)
    expect(within(card).getByLabelText(en.keyInput)).toBeTruthy()
    expect(within(card).queryByRole('button', { name: deepSeekCopy(en.editProvider) })).toBeNull()
  })

  it('dispatches the provider-card seat per rendered row, keyed by the namespace of the adapter that serves it', async () => {
    const { renderSlot } = await mountFace(await withProviderRows())
    const cards = cardSeatCalls(renderSlot)
    expect(cards).toContainEqual(['openai', true, true, 'llm-pi-ai'])
    expect(cards).toContainEqual(['deepseek-official', true, false, 'llm-deepseek'])
    // A pi-ai provider row is a namespace of its own, and its card goes to the same registrant as a dict route's.
    expect(cards).toContainEqual(['team-gateway', true, false, 'llm-pi-ai'])
    // The footer seat renders once below the rows and the add controls.
    expect(renderSlot.mock.calls.filter(call => call[0] === 'settings.models.footer')).toEqual([
      ['settings.models.footer', {}],
    ])
  })

  it('dispatches the provider-card seat inside the first-run setup card', async () => {
    const { renderSlot } = await mountFirstRun()
    expect(cardSeatCalls(renderSlot)).toContainEqual(['deepseek-official', true, false, 'llm-deepseek'])
  })

  it('dispatches the provider-card seat on the add-provider draft with its dormant row', async () => {
    const { renderSlot } = await mountSection()
    renderSlot.mockClear()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(cardSeatCalls(renderSlot)).toContainEqual(['anthropic', false, false, 'llm-pi-ai'])
  })

  it('derives the draft seat\'s key fact from the page\'s conventional reference', async () => {
    const scripted = scriptedFace()
    scripted.face.credentials.describe.mockImplementation((refs: string[]) => Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, {
        configured: ref === 'OPENAI_API_KEY' || ref === 'ANTHROPIC_API_KEY',
        writable: true,
      }])),
    )))
    const { renderSlot } = await mountFace(scripted)
    renderSlot.mockClear()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    // The dormant row names no reference yet; the seat still reports the
    // derived ANTHROPIC_API_KEY the editor itself displays as configured.
    expect(cardSeatCalls(renderSlot)).toContainEqual(['anthropic', false, true, 'llm-pi-ai'])
  })

  it('skips the draft seat when a refresh drops the dormant row', async () => {
    const { renderSlot, face, controller } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    const directory = [
      { provider: 'deepseek-official', displayName: 'DeepSeek', settingsNs: 'llm-deepseek', settingsPath: [], active: true },
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'], active: true },
    ].map(({ active: _active, ...entry }) => entry)
    const answer = Promise.withResolvers<ReturnType<typeof remoteOk<typeof directory>>>()
    face.llm.listConfigurableProviders.mockImplementation(() => answer.promise)
    // The refresh first renders its loading frame over the previous directory, which still has the row.
    let refresh: Promise<void> | undefined
    await act(async () => { refresh = controller.load() })
    renderSlot.mockClear()
    await act(async () => {
      answer.resolve(remoteOk(directory))
      await refresh
    })
    // The draft card is still open while its row is gone from the directory.
    expect(screen.getByLabelText(en.keyInput)).toBeTruthy()
    expect(cardSeatCalls(renderSlot).some(([provider]) => provider === 'anthropic')).toBe(false)
  })
  it('renders the unkeyed whole-section provider as an open setup card in the first-run posture', async () => {
    await mountFirstRun()
    // Nothing is reachable yet, and DeepSeek has no configured credential and
    // no stored apiKey → setup card.
    expect(screen.getByText('DeepSeek')).toBeTruthy()
    expect(screen.getByLabelText(en.keyInput)).toBeTruthy()
    expect(screen.getByText('openai')).toBeTruthy()
    expect(screen.queryByText('Active')).toBeNull()
    expect(screen.queryByText('Inactive')).toBeNull()
    expect(screen.getByText(en.add)).toBeTruthy()
  })

  it('leaves the unkeyed provider a plain row once another provider is usable', async () => {
    await mountSection()
    // openai's key is stored, so the user is not blocked and nothing on the
    // page opens itself over them.
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    const configured = screen.getByRole('img', { name: en.credentialConfigured })
    expect(configured.getAttribute('title')).toBe(en.credentialConfigured)
    expect(configured.className).toContain('credentialDotConfigured')
    expect(configured.closest('li')?.textContent).toContain('openai')
    // A missing key is worded beside its dot; the dot alone carries no name.
    const missing = screen.getByText(en.credentialMissing)
    expect(missing.closest('li')?.textContent).toContain('DeepSeek')
    expect(missing.querySelector('[aria-hidden="true"]')?.className).toContain('credentialDotMissing')
    expect(screen.queryByRole('img', { name: en.credentialMissing })).toBeNull()
    // The card is still one click away.
    fireEvent.click(screen.getByRole('button', { name: deepSeekCopy(en.editProvider) }))
    expect(screen.getByLabelText(en.keyInput)).toBeTruthy()
  })

  it('marks only a confirmed missing reference and leaves native or unavailable state unmarked', async () => {
    const { face } = scriptedFace()
    face.credentials.describe.mockImplementation((refs: string[]) => Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, { configured: false, writable: true }])),
    )))
    const controller = new ModelsSettingsStore(ctxWith(face), settingsSchema, new SettingsDescribeMirror(ctxWith(face)))
    await controller.load()
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face)}
      schema={settingsSchema}
      t={t}
      renderSlot={() => null}
    />)

    const missing = screen.getByText(en.credentialMissing)
    expect(missing.querySelector('[aria-hidden="true"]')?.className).toContain('credentialDotMissing')
    expect(missing.closest('li')?.textContent).toContain('openai')
    expect(screen.queryByRole('img', { name: en.credentialConfigured })).toBeNull()
    const unmarked = screen.getByText('zombie').closest('li')
    expect(unmarked?.querySelector('[role="img"]')).toBeNull()
    expect(unmarked?.textContent).not.toContain(en.credentialMissing)
  })

  it('turns the setup card into a row once the credential reports configured', async () => {
    const { face } = await mountFirstRun()
    face.credentials.describe.mockImplementation((refs: string[]) => Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, { configured: true, writable: true }])),
    )))
    const controller = new ModelsSettingsStore(ctxWith(face), settingsSchema, new SettingsDescribeMirror(ctxWith(face)))
    await controller.load()
    cleanup()
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face)}
      schema={settingsSchema}
      t={t}
      renderSlot={() => null}
    />)
    // Now a row with an Edit button, not an open card.
    expect(screen.getAllByText(en.edit).length).toBeGreaterThan(1)
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
  })

  it('decides setup need from the joined credential state and the first-run posture', () => {
    const entry = { provider: 'p', displayName: 'p', settingsNs: 'llm-deepseek', settingsPath: [], active: true }
    const row = (credential: ProviderRow['credential']): ProviderRow => ({
      entry,
      configured: true,
      removable: false,
      adapterNs: 'llm-deepseek',
      apiKeyEnv: 'X',
      credential,
    })
    expect(needsSetup(row(undefined), false)).toBe(true)
    expect(needsSetup(row({ configured: true, writable: true }), false)).toBe(false)
    const nested = { ...row(undefined), entry: { ...entry, settingsPath: ['providers', 'x'] } }
    expect(needsSetup(nested, false)).toBe(false)
    // A pi-ai provider row is one that a composition layer added, so it waits for its key as an ordinary row.
    const providerRow = { ...row(undefined), entry: { ...entry, settingsNs: 'hub-team' }, adapterNs: 'llm-pi-ai' }
    expect(needsSetup(providerRow, false)).toBe(false)
    // A user who can already reach some provider is not in the first-run
    // posture, so nothing on the page opens itself.
    expect(needsSetup(row(undefined), true)).toBe(false)
  })

  it('derives conventional credential references from route ids', () => {
    expect(deriveKeyRef('anthropic')).toBe('ANTHROPIC_API_KEY')
    expect(deriveKeyRef('minimax-cn')).toBe('MINIMAX_CN_API_KEY')
  })

  it('uses one stable provider identity in action copy', () => {
    const target = { provider: 'deepseek-official', displayName: 'DeepSeek' }
    expect(providerTargetLabel(target)).toBe('DeepSeek (deepseek-official)')
    expect(providerCopy(en.deleteTitle, target)).toBe('Delete DeepSeek (deepseek-official)?')
    expect(providerTargetLabel(OPENAI_TARGET)).toBe('openai')
  })

  it('names only changed fields instead of rebuilding the section', () => {
    expect(pathOps(['providers', 'openai'], { baseURL: 'https://old', reasoning: 'high' }, { reasoning: 'high' }))
      .toEqual([{ op: 'unset', path: ['providers', 'openai', 'baseURL'] }])
    expect(pathOps([], { b: 1 }, { b: 2, d: 3 }))
      .toEqual([{ op: 'set', path: ['b'], value: 2 }, { op: 'set', path: ['d'], value: 3 }])
    expect(pathOps([], undefined, {})).toEqual([])
    expect(pathOps([], { a: 1 }, { a: 1 })).toEqual([])
    expect(pathOps([], { p: { m: 'x', n: 1 } }, { p: { m: 'y' } }))
      .toEqual([{ op: 'set', path: ['p', 'm'], value: 'y' }, { op: 'unset', path: ['p', 'n'] }])
    expect(pathOps([], {}, { p: { m: 'x' } })).toEqual([{ op: 'set', path: ['p', 'm'], value: 'x' }])
    expect(pathOps([], { p: 'x' }, { p: { m: 'x' } })).toEqual([{ op: 'set', path: ['p'], value: { m: 'x' } }])
  })

  it('stores a typed key write-only from the setup card without touching settings', async () => {
    const { set, mutate, face } = await mountFirstRun()
    const key = screen.getByLabelText<HTMLInputElement>(en.keyInput)
    fireEvent.change(key, { target: { value: '  sk-live  ' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(set).toHaveBeenCalledWith('DEEPSEEK_API_KEY', 'sk-live') })
    expect(mutate).not.toHaveBeenCalled()
    // The saved key re-loads the join; the settings answer rides the shared
    // mirror, so the reload shows as a directory read rather than a describe.
    await waitFor(() => { expect(face.llm.listProviders.mock.calls.length).toBeGreaterThan(1) })
    expect((await screen.findByRole('status')).textContent).toBe(
      providerCopy(en.savedProvider, { provider: 'deepseek-official', displayName: 'DeepSeek' }),
    )
    fireEvent.click(screen.getByText(en.add))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('reuses the provider editor as a required credential-only onboarding form', async () => {
    let finishSet: ((response: { ok: true; value: undefined }) => void) | undefined
    const set = vi.fn(() => new Promise<{ ok: true; value: undefined }>((resolve) => {
      finishSet = resolve
    }))
    const { face, mutate } = scriptedFace({ set })
    const onClose = vi.fn()
    const onSubmitCredential = vi.fn()
    const { ProviderEditor } = await import('../src/client/ProviderEditor.tsx')

    render(<ProviderEditor
      provider="deepseek-official"
      displayName="DeepSeek"
      hideTitle
      namespace={wireNamespaces()[0]!}
      schema={settingsSchema}
      settingsPath={[]}
      operations={operationsWith(face)}
      t={t}
      readOnly={false}
      credentialOnly
      credentialRequired
      autoFocusCredential
      cancelLabelKey="onboardingLater"
      submitLabelKey="create"
      submitBusyLabelKey="creating"
      onClose={onClose}
      onSubmitCredential={onSubmitCredential}
    />)

    const key = screen.getByLabelText<HTMLInputElement>(en.keyInput)
    const save = screen.getByText<HTMLButtonElement>(en.create)
    expect(document.activeElement).toBe(key)
    expect(key.required).toBe(true)
    expect(save.disabled).toBe(true)
    expect(screen.getByText(en.onboardingLater)).toBeTruthy()
    expect(screen.queryByText(en.customized)).toBeNull()
    expect(screen.queryByText(en.models)).toBeNull()
    expect(screen.queryByLabelText(en.baseUrl)).toBeNull()
    // A form this short never scrolls its actions out of view, so its footer does not stick.
    expect(editorFooter(en.create).className).not.toContain('editorFooterSticky')

    fireEvent.change(key, { target: { value: '   ' } })
    expect(screen.getByText(en.keyRequired)).toBeTruthy()
    expect(key.getAttribute('aria-invalid')).toBe('true')
    expect(save.disabled).toBe(true)

    // An ill-formed key leaves Save available; pressing it stores nothing and
    // returns the keyboard to the field.
    fireEvent.change(key, { target: { value: 'DEEPSEEK_API_KEY=sk-onboarding' } })
    expect(screen.getByText(en.keyIllegalCharacters)).toBeTruthy()
    expect(key.getAttribute('aria-invalid')).toBe('true')
    expect(save.disabled).toBe(false)
    save.focus()
    fireEvent.click(save)
    expect(document.activeElement).toBe(key)
    expect(onSubmitCredential).not.toHaveBeenCalled()
    expect(set).not.toHaveBeenCalled()

    fireEvent.change(key, { target: { value: '  sk-onboarding  ' } })
    expect(screen.queryByText(en.keyRequired)).toBeNull()
    expect(screen.queryByText(en.keyIllegalCharacters)).toBeNull()
    expect(key.getAttribute('aria-invalid')).toBe('false')
    expect(save.disabled).toBe(false)
    fireEvent.click(save)

    expect(await screen.findByText(en.creating)).toBeTruthy()
    expect(set).toHaveBeenCalledWith('DEEPSEEK_API_KEY', 'sk-onboarding')
    expect(mutate).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    if (finishSet === undefined) throw new Error('credential write did not start')
    await act(async () => {
      finishSet?.(remoteOk(undefined))
      await Promise.resolve()
    })
    expect(onClose).toHaveBeenCalledWith(true)
  })

  it('applies customized deepseek fields as path ops', async () => {
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    fireEvent.click(screen.getByText(en.customized))
    const baseURL = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    // The deepseek placeholder is pinned to the public endpoint, not the
    // effective value (which may reflect a launch-environment override).
    expect(baseURL.placeholder).toBe('https://api.deepseek.com/anthropic')
    fireEvent.change(baseURL, { target: { value: 'https://next2' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    // Only the field that actually changed: reasoningEffort was already
    // 'high' in the loaded profile, so it produces no op.
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{ op: 'set', path: ['baseURL'], value: 'https://next2' }],
      0,
    ])
  })

  it('materializes inherited models and adds an arbitrary DeepSeek id', async () => {
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    // An inherited list carries no state text and nothing to restore, and its
    // rows read as text until one is unfolded.
    expect(screen.queryByText(en.modelsCustomized)).toBeNull()
    expect(screen.queryByText(en.resetModels)).toBeNull()
    expect(foldedModelIds()).toEqual(['deepseek-v4-flash', 'deepseek-v4-pro'])
    expect(screen.queryByLabelText(new RegExp(en.modelId))).toBeNull()

    fireEvent.click(screen.getByText(en.addModel))
    // The row without an ID joins unfolded, since only its fields can name it;
    // the named rows stay folded.
    expect(rowToggle(3).getAttribute('aria-expanded')).toBe('true')
    expect(foldedModelIds()).toEqual(['deepseek-v4-flash', 'deepseek-v4-pro'])
    expect(screen.getByText(en.modelsCustomized)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(`${en.modelId} 3`), { target: { value: 'private-preview' } })
    fireEvent.change(screen.getByLabelText(`${en.modelName} 3`), { target: { value: 'Private Preview' } })
    // Only row 3 is open, so its capacity is addressed by its own label.
    fireEvent.change(screen.getByLabelText(`${en.contextWindow} 3`), { target: { value: '131072' } })
    // An added DeepSeek row starts with image input selected.
    const inputs = within(screen.getByRole('group', { name: `${en.modelInputTypes} 3` }))
    expect(inputs.getByRole('checkbox', { name: en.modelInputText })).toHaveProperty('checked', true)
    expect(inputs.getByRole('checkbox', { name: en.modelInputImage })).toHaveProperty('checked', true)
    // Clearing image and selecting it again writes the row back through the editor.
    fireEvent.click(inputs.getByRole('checkbox', { name: en.modelInputImage }))
    expect(inputs.getByRole('checkbox', { name: en.modelInputImage })).toHaveProperty('checked', false)
    fireEvent.click(inputs.getByRole('checkbox', { name: en.modelInputImage }))
    expect(inputs.getByRole('checkbox', { name: en.modelInputImage })).toHaveProperty('checked', true)
    fireEvent.click(screen.getByText(en.apply))

    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{
        op: 'set',
        path: ['models'],
        value: [
          ...DEFAULT_DEEPSEEK_MODELS,
          { id: 'private-preview', name: 'Private Preview', contextWindow: 131_072, inputModalities: ['text', 'image'] },
        ],
      }],
      0,
    ])
  })

  it('edits the DeepSeek endpoint and credential without a protocol selection', async () => {
    const namespace: SettingsNamespaceView = {
      ...wireNamespaces()[0]!,
      ns: 'llm-deepseek',
      value: { apiKeyEnv: 'DEEPSEEK_API_KEY', models: DEFAULT_DEEPSEEK_MODELS },
      user: {},
    }
    const { face, mutate, set } = scriptedFace({
      mutate: vi.fn(() => Promise.resolve(remoteOk(namespace))),
    })
    const { ProviderEditor } = await import('../src/client/ProviderEditor.tsx')
    render(<ProviderEditor
      provider="deepseek-official"
      displayName="DeepSeek"
      namespace={namespace}
      schema={settingsSchema}
      settingsPath={[]}
      operations={operationsWith(face)}
      t={t}
      readOnly={false}
      onClose={vi.fn()}
    />)
    fireEvent.click(screen.getByText(en.customized))
    expect(screen.getByLabelText<HTMLInputElement>(en.baseUrl).placeholder)
      .toBe('https://api.deepseek.com/anthropic')
    expect(screen.queryByLabelText(en.customApi)).toBeNull()
    expect(screen.getByText(en.deepSeekEndpointHint)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(en.keyInput), { target: { value: 'sk-messages-test' } })
    fireEvent.change(screen.getByLabelText(en.baseUrl), { target: { value: 'https://messages.example/anthropic' } })
    expandRow(1)
    fireEvent.change(screen.getByLabelText(`${en.modelName} 1`), { target: { value: 'Messages Flash' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(set).toHaveBeenCalledWith('DEEPSEEK_API_KEY', 'sk-messages-test') })
    expect(mutate.mock.calls).toEqual([[
      'llm-deepseek',
      [
        { op: 'set', path: ['baseURL'], value: 'https://messages.example/anthropic' },
        { op: 'set', path: ['models'], value: [
          { ...DEFAULT_DEEPSEEK_MODELS[0], name: 'Messages Flash' },
          DEFAULT_DEEPSEEK_MODELS[1],
        ] },
      ],
      0,
    ]])
  })

  it('rejects duplicate DeepSeek model ids before writing', async () => {
    const { mutate } = await mountDeepSeekCard()
    fireEvent.click(screen.getByText(en.addModel))
    const id = screen.getByLabelText<HTMLInputElement>(`${en.modelId} 3`)
    fireEvent.change(id, { target: { value: 'deepseek-v4-flash' } })
    // Nothing is marked while the row is typed, and Apply stays available.
    expect(refusalOf(id)).toBeNull()
    expect(screen.queryByText(en.modelIdDuplicate)).toBeNull()
    expect(screen.getByText<HTMLButtonElement>(en.apply).disabled).toBe(false)

    fireEvent.click(screen.getByText(en.apply))
    // The refused field says why under its own input and takes the keyboard;
    // the footer that stays in view names no row.
    expect(refusalOf(id)).toBe(en.modelIdDuplicate)
    expect(id.closest('[data-row-key]')?.hasAttribute('data-invalid')).toBe(true)
    expect(document.activeElement).toBe(id)
    expect(editorNotes()).toBe('')
    expect(editorFooter().className).toContain('editorFooterSticky')
    expect(mutate).not.toHaveBeenCalled()

    fireEvent.change(id, { target: { value: 'deepseek-v4-max' } })
    expect(refusalOf(id)).toBeNull()
    expect(screen.queryByText(en.modelIdDuplicate)).toBeNull()
    expect(id.closest('[data-row-key]')?.hasAttribute('data-invalid')).toBe(false)
  })

  it('marks every refused model field on its own row, unfolds what hides them, and writes once each is fixed', async () => {
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    const field = (label: string, position: number) => screen.getByLabelText<HTMLInputElement>(`${label} ${String(position)}`)
    const marked = () => [...document.querySelectorAll('[data-row-key]')].map(row => row.hasAttribute('data-invalid'))
    // An output cap nobody can read on a row that is folded again, a row with
    // no ID, and a row repeating the first row's ID, all under a folded list.
    expandRow(2)
    fireEvent.change(field(en.maxTokens, 2), { target: { value: 'plenty' } })
    fireEvent.click(rowToggle(2))
    fireEvent.click(screen.getByText(en.addModel))
    fireEvent.click(screen.getByText(en.addModel))
    fireEvent.change(field(en.modelId, 4), { target: { value: 'deepseek-v4-flash' } })
    fireEvent.click(screen.getByRole('button', { name: en.models }))
    expect(marked()).toEqual([false, false, false, false])

    fireEvent.click(screen.getByText(en.apply))
    expect(mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: en.models }).getAttribute('aria-expanded')).toBe('true')
    // A row that passes stays folded and unmarked.
    expect(rowToggle(1).getAttribute('aria-expanded')).toBe('false')
    expect(marked()).toEqual([false, true, true, true])
    expect(refusalOf(field(en.maxTokens, 2))).toBe(en.modelMaxTokensInvalid)
    expect(refusalOf(field(en.contextWindow, 2))).toBeNull()
    expect(refusalOf(field(en.modelId, 3))).toBe(en.modelIdRequired)
    expect(refusalOf(field(en.modelId, 4))).toBe(en.modelIdDuplicate)
    expect(document.activeElement).toBe(field(en.maxTokens, 2))

    // Each mark leaves with its own fault.
    fireEvent.change(field(en.maxTokens, 2), { target: { value: '64K' } })
    expect(marked()).toEqual([false, false, true, true])
    fireEvent.change(field(en.modelId, 3), { target: { value: 'private-preview' } })
    expect(marked()).toEqual([false, false, false, true])
    expect(refusalOf(field(en.modelId, 4))).toBe(en.modelIdDuplicate)
    fireEvent.change(field(en.modelId, 4), { target: { value: 'private-preview-2' } })
    expect(document.querySelector('[aria-invalid="true"]')).toBeNull()

    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{
        op: 'set',
        path: ['models'],
        value: [
          DEFAULT_DEEPSEEK_MODELS[0],
          { ...DEFAULT_DEEPSEEK_MODELS[1], maxTokens: 64_000 },
          { id: 'private-preview', inputModalities: ['text', 'image'] },
          { id: 'private-preview-2', inputModalities: ['text', 'image'] },
        ],
      }],
      0,
    ])
  })

  it('validates every adapter-owned model catalog invariant', () => {
    expect(modelDrafts(undefined)).toEqual([])
    expect(modelDrafts([null, 'bad', { id: 'ok' }])).toEqual([{}, {}, { id: 'ok' }])
    expect(validateDeepSeekModels([{}])).toEqual({ index: 0, key: 'modelIdRequired' })
    expect(validateDeepSeekModels([{ id: 'same' }, { id: 'same' }]))
      .toEqual({ index: 1, key: 'modelIdDuplicate' })
    expect(validateDeepSeekModels([{ id: 'model', name: '' }]))
      .toEqual({ index: 0, key: 'modelNameInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', contextWindow: null }]))
      .toEqual({ index: 0, key: 'modelContextInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', contextWindow: 1.5 }]))
      .toEqual({ index: 0, key: 'modelContextInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', contextWindow: 0 }]))
      .toEqual({ index: 0, key: 'modelContextInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', contextWindow: 1 }])).toBeUndefined()
    expect(validateDeepSeekModels([{ id: 'model', maxTokens: null }]))
      .toEqual({ index: 0, key: 'modelMaxTokensInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', maxTokens: 1.5 }]))
      .toEqual({ index: 0, key: 'modelMaxTokensInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', maxTokens: 0 }]))
      .toEqual({ index: 0, key: 'modelMaxTokensInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', maxTokens: 8192 }])).toBeUndefined()
    expect(validateDeepSeekModels([{ id: 'model', pricing: { input: 0.3 } }]))
      .toEqual({ index: 0, key: 'modelPriceInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', pricing: { input: Number.NaN, output: 1 } }]))
      .toEqual({ index: 0, key: 'modelPriceInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', pricing: 'free' }]))
      .toEqual({ index: 0, key: 'modelPriceInvalid' })
    expect(validateDeepSeekModels([{ id: 'model', pricing: { input: 0.3, output: 1.2, cacheRead: 0.03 } }])).toBeUndefined()
  })

  it('reports every failing field of every row, and the first of them as the catalog failure', () => {
    const models = [
      { id: 'model', name: '', maxTokens: 0 },
      { id: 'fine', contextWindow: 131_072 },
      { id: ' model ', contextWindow: 1.5, maxTokens: null },
      {},
    ]
    expect(modelRowFailures(models).map(row => [...row])).toEqual([
      [['name', 'modelNameInvalid'], ['maxTokens', 'modelMaxTokensInvalid']],
      [],
      [['id', 'modelIdDuplicate'], ['contextWindow', 'modelContextInvalid'], ['maxTokens', 'modelMaxTokensInvalid']],
      [['id', 'modelIdRequired']],
    ])
    expect(validateDeepSeekModels(models)).toEqual({ index: 0, key: 'modelNameInvalid' })
    // A value that is not a list has no rows to refuse.
    expect(modelRowFailures(undefined)).toEqual([])
    expect(modelRowFailures('models')).toEqual([])
  })

  it('reads context windows written as counts, thousands, or millions', () => {
    expect(parseCapacity('')).toBeUndefined()
    expect(parseCapacity('   ')).toBeUndefined()
    expect(parseCapacity('131072')).toBe(131_072)
    expect(parseCapacity(' 256K ')).toBe(256_000)
    expect(parseCapacity('256k')).toBe(256_000)
    expect(parseCapacity('1M')).toBe(1_000_000)
    expect(parseCapacity('1m')).toBe(1_000_000)
    // 1M is 1000K, not 1024K: capacities are quoted in decimal.
    expect(parseCapacity('1M')).toBe(parseCapacity('1000K'))
    // 2.3 * 1e6 is a few ULPs high in binary floating point; an integral
    // intent must not become a fractional count the validator rejects.
    expect(parseCapacity('2.3M')).toBe(2_300_000)
    expect(Number.isInteger(parseCapacity('1.5M'))).toBe(true)
    // A genuinely fractional count survives as one, for the validator to reject.
    expect(parseCapacity('0.0001K')).toBeCloseTo(0.1)
    expect(parseCapacity('abc')).toBeNaN()
    expect(parseCapacity('1G')).toBeNaN()
    expect(parseCapacity('1M1')).toBeNaN()
  })

  it('spells a stored count in the shortest form that round-trips', () => {
    expect(formatCapacity(1_000_000)).toBe('1M')
    expect(formatCapacity(256_000)).toBe('256K')
    expect(formatCapacity(1_500_000)).toBe('1500K')
    expect(formatCapacity(131_072)).toBe('131072')
    // Values the validator will reject are shown as-is rather than dressed up.
    expect(formatCapacity(Number.NaN)).toBe('NaN')
    expect(formatCapacity(0)).toBe('0')
    for (const text of ['1M', '256K', '131072', '1500K']) {
      expect(formatCapacity(parseCapacity(text) as number)).toBe(text)
    }
  })

  it('accepts a suffixed context window and stores the plain count', async () => {
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    expandRow(1)
    expandRow(2)
    const windows = capacityInputs(en.contextWindow)
    // The inherited 1000000 reads back short.
    expect((windows[0] as HTMLInputElement).value).toBe('1M')

    // Keystrokes stay verbatim while the row has focus, so typing `1000` does
    // not rewrite itself to `1K` mid-word.
    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: '1000' } })
    expect((windows[0] as HTMLInputElement).value).toBe('1000')
    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: '1000K' } })
    expect((windows[0] as HTMLInputElement).value).toBe('1000K')
    // Blur settles the row to the canonical spelling of the same count.
    fireEvent.blur(windows[0] as HTMLInputElement)
    expect((windows[0] as HTMLInputElement).value).toBe('1M')

    fireEvent.change(windows[1] as HTMLInputElement, { target: { value: '256K' } })
    fireEvent.blur(windows[1] as HTMLInputElement)
    fireEvent.click(screen.getByText(en.apply))

    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{
        op: 'set',
        path: ['models'],
        value: [
          { ...DEFAULT_DEEPSEEK_MODELS[0], contextWindow: 1_000_000 },
          { ...DEFAULT_DEEPSEEK_MODELS[1], contextWindow: 256_000 },
        ],
      }],
      0,
    ])
  })

  it('keeps unreadable context-window text on screen and refuses the write', async () => {
    const { mutate } = await mountDeepSeekCard()
    expandRow(1)
    expandRow(2)
    const windows = capacityInputs(en.contextWindow)
    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: '1 gazillion' } })
    // Blurring a row that is not the edited one leaves the buffer alone.
    fireEvent.blur(windows[1] as HTMLInputElement)
    fireEvent.blur(windows[0] as HTMLInputElement)
    // The text the user typed is still there to correct.
    expect((windows[0] as HTMLInputElement).value).toBe('1 gazillion')

    fireEvent.click(screen.getByText(en.apply))
    expect(mutate).not.toHaveBeenCalled()
    // The reason sits under the text it refuses, which takes the keyboard.
    expect(refusalOf(windows[0] as HTMLInputElement)).toBe(en.modelContextInvalid)
    expect(refusalOf(windows[1] as HTMLInputElement)).toBeNull()
    expect(document.activeElement).toBe(windows[0])
    expect((windows[0] as HTMLInputElement).value).toBe('1 gazillion')
    expect(editorNotes()).toBe('')

    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: '512K' } })
    expect(refusalOf(windows[0] as HTMLInputElement)).toBeNull()
    expect(screen.queryByText(en.modelContextInvalid)).toBeNull()
  })

  it.each([
    ['the schema default', undefined],
    ['the composition entry', { models: [{ id: 'pinned-by-deployment' }] }],
  ])('restores %s the moment the override is dropped, not after a reload', async (_label, base) => {
    // The regression: reset read the EFFECTIVE value, which still carries the
    // stored override until the unset is applied — so the rows did not change
    // and the catalog only looked restored after reopening the card.
    const { face } = scriptedFace()
    const stored = { models: [{ id: 'user-only-model', name: 'User Only' }] }
    const overridden: SettingsNamespaceView = {
      ns: 'llm-deepseek',
      schema: JSON.parse(JSON.stringify(DeepSeekConfig.toJSON())) as JsonValue,
      value: { ...stored, defaultContextWindow: 1_000_000 },
      ...base === undefined ? {} : { base },
      user: stored,
      autoGenerate: true, applies: 'live',
      secrets: [],
      revision: 0,
    }
    const { ProviderEditor } = await import('../src/client/ProviderEditor.tsx')
    render(<ProviderEditor
      provider="deepseek-official"
      displayName="DeepSeek"
      namespace={overridden}
      schema={settingsSchema}
      settingsPath={[]}
      operations={operationsWith(face)}
      t={t}
      readOnly={false}
      onClose={() => {}}
    />)
    expect(screen.getByText(en.modelsCustomized)).toBeTruthy()
    expect(foldedModelIds()).toEqual(['user-only-model'])

    fireEvent.click(screen.getByText(en.resetModels))

    // An inherited list has no state to name and nothing to restore.
    expect(screen.queryByText(en.modelsCustomized)).toBeNull()
    expect(screen.queryByText(en.resetModels)).toBeNull()
    expect(foldedModelIds())
      .toEqual(base === undefined ? ['deepseek-v4-flash', 'deepseek-v4-pro'] : ['pinned-by-deployment'])
  })

  it('keeps every row\'s unreadable text, not just the last one edited', async () => {
    // The regression: one active buffer meant editing a second row displaced
    // the first, which then fell back to rendering its stored NaN as `NaN` —
    // losing the text the user was told they could still correct.
    await mountDeepSeekCard()
    expandRow(1)
    expandRow(2)
    const windows = capacityInputs(en.contextWindow)
    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: 'not a number' } })
    fireEvent.blur(windows[0] as HTMLInputElement)
    fireEvent.change(windows[1] as HTMLInputElement, { target: { value: '2M' } })

    expect((windows[0] as HTMLInputElement).value).toBe('not a number')
    expect((windows[1] as HTMLInputElement).value).toBe('2M')
  })

  it('re-keys the typed text around a removed row', async () => {
    await mountDeepSeekCard()
    const windows = (): HTMLInputElement[] => capacityInputs(en.contextWindow)
    const removeRow = (at: number): void => {
      fireEvent.click(screen.getAllByLabelText(new RegExp(en.removeModel))[at] as HTMLElement)
    }
    // Three rows, with text parked on the outer two. The added row has no ID
    // yet and is already unfolded.
    fireEvent.click(screen.getByText(en.addModel))
    expandRow(1)
    expandRow(2)
    expect(rowToggle(3).getAttribute('aria-expanded')).toBe('true')
    fireEvent.change(windows()[0] as HTMLInputElement, { target: { value: 'top text' } })
    fireEvent.blur(windows()[0] as HTMLInputElement)
    fireEvent.change(windows()[2] as HTMLInputElement, { target: { value: 'bottom text' } })
    fireEvent.blur(windows()[2] as HTMLInputElement)

    // Dropping the middle row leaves the row above untouched and carries the
    // row below down with its own text, rather than stranding it.
    removeRow(1)
    expect(windows()).toHaveLength(2)
    expect((windows()[0] as HTMLInputElement).value).toBe('top text')
    expect((windows()[1] as HTMLInputElement).value).toBe('bottom text')

    // Dropping a row that holds text takes that text with it; the survivor
    // keeps its own rather than inheriting the deleted row's.
    removeRow(0)
    expect(windows()).toHaveLength(1)
    expect((windows()[0] as HTMLInputElement).value).toBe('bottom text')
  })

  it('drops the typed text when reset replaces the rows it annotated', async () => {
    // The regression: reset removed the override but left the buffer, so an
    // inherited row displayed text no settings layer stores — and because an
    // unreadable buffer never settles, it stayed there indefinitely.
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    expandRow(1)
    const windows = capacityInputs(en.contextWindow)
    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: 'garbage' } })
    fireEvent.blur(windows[0] as HTMLInputElement)
    fireEvent.click(screen.getByText(en.resetModels))

    // Reset collapses every row, so the restored capacity needs opening again.
    expandRow(1)
    const restored = capacityInputs(en.contextWindow)
    expect((restored[0] as HTMLInputElement).value).toBe('1M')

    // Reset put the draft back where it started, so Apply writes nothing at
    // all rather than persisting whatever the stale text had parsed to.
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(screen.queryByText(en.apply)).toBeNull() })
    expect(mutate).not.toHaveBeenCalled()
  })

  it('edits an output cap per model and carries its text across a removal', async () => {
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    expandRow(1)
    expandRow(2)
    // The profile's own cap is the placeholder both rows inherit.
    expect(capacityInputs(en.maxTokens).map(input => input.placeholder)).toEqual(['256K', '256K'])

    fireEvent.change(screen.getByLabelText(`${en.maxTokens} 2`), { target: { value: '64K' } })
    fireEvent.blur(screen.getByLabelText(`${en.maxTokens} 2`))
    expect(screen.getByLabelText<HTMLInputElement>(`${en.maxTokens} 2`).value).toBe('64K')

    // Dropping the row above carries the cap text down with its own row.
    fireEvent.click(screen.getAllByLabelText(new RegExp(en.removeModel))[0] as HTMLElement)
    expect(screen.getByLabelText<HTMLInputElement>(`${en.maxTokens} 1`).value).toBe('64K')
    // A second press folds the row back to its text.
    fireEvent.click(rowToggle(1))
    expect(screen.queryByLabelText(`${en.maxTokens} 1`)).toBeNull()
    expect(foldedModelIds()).toEqual(['deepseek-v4-pro'])

    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{
        op: 'set',
        path: ['models'],
        value: [{ ...DEFAULT_DEEPSEEK_MODELS[1], maxTokens: 64_000 }],
      }],
      0,
    ])
  })

  it('settles a pasted id and refuses whitespace that would never match', async () => {
    await mountDeepSeekCard()
    expandRow(1)
    const id = screen.getByLabelText<HTMLInputElement>(`${en.modelId} 1`)
    fireEvent.change(id, { target: { value: '  deepseek-v4-flash  ' } })
    fireEvent.blur(id)
    expect(id.value).toBe('deepseek-v4-flash')
    // A settled id needs no second trim.
    fireEvent.blur(id)
    expect(id.value).toBe('deepseek-v4-flash')

    // An id that is only whitespace is as absent as an empty one, and a padded
    // id is a duplicate of its trimmed twin.
    expect(validateDeepSeekModels([{ id: '   ' }])).toEqual({ index: 0, key: 'modelIdRequired' })
    expect(validateDeepSeekModels([{ id: 'model' }, { id: 'model ' }]))
      .toEqual({ index: 1, key: 'modelIdDuplicate' })
  })

  it('renders malformed draft fallbacks without inventing catalog values', () => {
    render(<DeepSeekModelsEditor
      models={[{}]}
      overridden={false}
      defaultContextWindow={undefined}
      defaultMaxTokens={undefined}
      t={t}
      disabled={true}
      attempt={0}
      onChange={vi.fn()}
      onReset={vi.fn()}
    />)
    // A folded row without an ID reads as the field's own name, marked as a
    // stand-in; pressing the text unfolds the row as its button does.
    const unnamed = screen.getByText(en.modelId)
    expect(unnamed.hasAttribute('data-unnamed')).toBe(true)
    fireEvent.click(unnamed)
    expect(rowToggle(1).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByLabelText<HTMLInputElement>(`${en.modelId} 1`).value).toBe('')
    expect(screen.getByLabelText<HTMLInputElement>(`${en.contextWindow} 1`).placeholder)
      .toBe(en.contextWindowPlaceholder)
    expect(screen.getByLabelText<HTMLInputElement>(`${en.maxTokens} 1`).placeholder)
      .toBe(en.maxTokensPlaceholder)
  })

  it('can empty and reset the model override, then clear optional fields without dropping hidden data', async () => {
    const { mutate } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteOk(wireNamespaces()[0]))),
    })
    fireEvent.click(screen.getAllByLabelText(new RegExp(en.removeModel))[0] as HTMLElement)
    fireEvent.click(screen.getByLabelText(new RegExp(en.removeModel)))
    expect(screen.getByText(en.modelsEmpty)).toBeTruthy()
    expect(screen.getByText(en.modelsCustomized)).toBeTruthy()
    fireEvent.click(screen.getByText(en.resetModels))
    expect(screen.queryByText(en.modelsEmpty)).toBeNull()
    expect(screen.queryByText(en.modelsCustomized)).toBeNull()
    expect(foldedModelIds()).toEqual(['deepseek-v4-flash', 'deepseek-v4-pro'])

    expandRow(1)
    const names = screen.getAllByLabelText(new RegExp(en.modelName))
    const windows = capacityInputs(en.contextWindow)
    fireEvent.change(names[0] as HTMLInputElement, { target: { value: '' } })
    fireEvent.change(windows[0] as HTMLInputElement, { target: { value: '' } })
    fireEvent.click(screen.getByText(en.apply))

    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{
        op: 'set',
        path: ['models'],
        value: [
          { id: 'deepseek-v4-flash', description: 'Preserved hidden detail' },
          DEFAULT_DEEPSEEK_MODELS[1],
        ],
      }],
      0,
    ])
  })

  it('clears an inherited override with an unset op, never a whole-section replace', async () => {
    // A whole-section replace would clobber sibling overrides to clear one field.
    const { mutate } = await mountDeepSeekCard()
    fireEvent.click(screen.getByText(en.customized))
    const url = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    expect(url.value).toBe('https://base')
    fireEvent.change(url, { target: { value: '' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    // This editor clears one field through an unset op so it cannot clobber
    // sibling overrides with a whole-section replacement.
    expect(mutate.mock.calls[0]).toEqual([
      'llm-deepseek',
      [{ op: 'unset', path: ['baseURL'] }],
      0,
    ])
  })

  it('pins the deepseek placeholder and clears typed input back to inherited', async () => {
    const { face } = scriptedFace()
    const bare: SettingsNamespaceView = {
      ns: 'llm-deepseek',
      schema: JSON.parse(JSON.stringify(DeepSeekConfig.toJSON())) as JsonValue,
      value: {},
      autoGenerate: true, applies: 'live',
      secrets: [],
      revision: 0,
    }
    const { ProviderEditor } = await import('../src/client/ProviderEditor.tsx')
    render(<ProviderEditor
      provider="deepseek-official"
      displayName="DeepSeek"
      namespace={bare}
      schema={settingsSchema}
      settingsPath={[]}
      operations={operationsWith(face)}
      t={t}
      readOnly={false}
      onClose={() => {}}
    />)
    fireEvent.click(screen.getByText(en.customized))
    const baseURL = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    expect(baseURL.placeholder).toBe('https://api.deepseek.com/anthropic')
    fireEvent.change(baseURL, { target: { value: 'https://x' } })
    expect(baseURL.value).toBe('https://x')
    fireEvent.change(baseURL, { target: { value: '' } })
    expect(baseURL.value).toBe('')
  })

  it('saves credentials without changing the default model', async () => {
    const { set } = await mountDeepSeekCard()
    fireEvent.change(await screen.findByLabelText(en.keyInput), { target: { value: 'test-key' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(screen.queryByText(en.apply)).toBeNull() })
    expect(set).toHaveBeenCalledOnce()
  })

  it('rejects an invalid draft before writing', async () => {
    const { mutate } = await mountDeepSeekCard()
    fireEvent.click(screen.getByText(en.customized))
    fireEvent.change(screen.getByLabelText(en.baseUrl), { target: { value: 'not-a-url' } })
    fireEvent.click(screen.getByText(en.apply))
    await screen.findByText(/baseURL/)
    expect(mutate).not.toHaveBeenCalled()
  })

  it('edits a pi-ai profile with the curated fields only', async () => {
    const { mutate } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.editProvider) }))
    // The configured credential shows as a status row, with no input until Replace.
    await screen.findByText(en.keyConfigured)
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en.keyReplace }))
    const editorKey = await screen.findByLabelText<HTMLInputElement>(en.keyInput)
    expect(editorKey.value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: en.keyKeep }))
    expect(screen.getByText(en.keyConfigured)).toBeTruthy()
    // pi-ai carries Base URL too: the stored override shows as the value and
    // the effective profile endpoint as its placeholder source.
    fireEvent.click(screen.getByText(en.customized))
    const url = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    expect(url.value).toBe('https://proxy')
    fireEvent.change(url, { target: { value: 'https://proxy/v2' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    // Only the edited field travels: apiKeyEnv and headers were already stored
    // with these values, so no op restates them.
    expect(mutate.mock.calls[0]).toEqual([
      'llm-pi-ai',
      [{ op: 'set', path: ['providers', 'openai', 'baseURL'], value: 'https://proxy/v2' }],
      0,
    ])
  })

  it('counts a native environment variable as the key and shows the default endpoint', async () => {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockImplementation(() => Promise.resolve(remoteOk([
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'] },
      {
        provider: 'anthropic', displayName: 'anthropic', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'anthropic'],
        defaultBaseURL: 'https://api.example.test/v1', nativeAuth: { env: ['EXAMPLE_TOKEN', 'EXAMPLE_KEY'], oauth: false },
      },
    ])))
    scripted.face.credentials.describe.mockImplementation((refs: string[]) => Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, ref === 'EXAMPLE_KEY'
        ? { configured: true, source: 'env', writable: true }
        : { configured: ref === 'OPENAI_API_KEY', writable: true }])),
    )))
    const { renderSlot, controller } = await mountFace(scripted)
    const anthropic = controller.store.getSnapshot().rows.find(row => row.entry.provider === 'anthropic')
    expect(anthropic?.nativeEnv).toBe('EXAMPLE_KEY')
    fireEvent.click(screen.getByText(en.add))
    fireEvent.click(await screen.findByRole('button', { name: en.addWithoutKey }))
    expect(screen.getByText(en.keyFromEnvironment.replace('{name}', 'EXAMPLE_KEY'))).toBeTruthy()
    expect(cardSeatCalls(renderSlot).find(call => call[0] === 'anthropic')?.[2]).toBe(true)
    fireEvent.click(screen.getByText(en.customized))
    expect(screen.getByLabelText<HTMLInputElement>(en.baseUrl).placeholder).toBe('https://api.example.test/v1')
  })

  /** Open the add card's editor for one catalog route whose variables have the given state. */
  async function openCloudRoute(describe: (refs: string[]) => Promise<unknown>): Promise<void> {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockImplementation(() => Promise.resolve(remoteOk([{
      provider: 'cloud', displayName: 'cloud', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'cloud'],
      baseURLEnv: ['CLOUD_PROJECT', 'CLOUD_REGION'],
      nativeAuth: { env: ['CLOUD_OAUTH_TOKEN', 'CLOUD_KEY', 'CLOUD_PROFILE', 'CLOUD_PROJECT'], oauth: true },
    }])))
    scripted.face.credentials.describe.mockImplementation(describe as never)
    await mountFace(scripted)
    fireEvent.click(screen.getByText(en.add))
    fireEvent.click(await screen.findByRole('button', { name: en.addWithoutKey }))
  }

  it('lists the variables a route accepts in order and names the one to set when none has a key', async () => {
    // A project variable builds the endpoint and holds no key, so it does not count as one.
    await openCloudRoute(refs => Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, { configured: ref === 'CLOUD_PROJECT', writable: true }])),
    )))
    const missing = en.keyEnvMissing.replace('{name}', 'CLOUD_KEY')
    expect(await screen.findByText(missing)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.keyEnvHelp }))
    expect(screen.getByRole('tooltip').textContent)
      .toBe(en.keyEnvHelpText.replace('{names}', 'CLOUD_KEY, CLOUD_PROFILE'))

    fireEvent.change(screen.getByLabelText(en.keyInput), { target: { value: 'sk-typed' } })
    expect(screen.queryByText(missing)).toBeNull()

    fireEvent.click(screen.getByText(en.customized))
    const hint = screen.getByText(en.baseUrlEnvironment.replace('{names}', 'CLOUD_PROJECT, CLOUD_REGION'))
    expect(screen.getByLabelText(en.baseUrl).getAttribute('aria-describedby')).toBe(hint.id)
  })

  it('says that the key was not checked when the credential read fails', async () => {
    await openCloudRoute(() => Promise.resolve(remoteFail('credentials are unavailable')))
    expect(await screen.findByText(en.keyUnchecked)).toBeTruthy()
    expect(screen.queryByText(en.keyEnvMissing.replace('{name}', 'CLOUD_KEY'))).toBeNull()
  })

  it('adds a dormant provider with a derived reference and stores its key', async () => {
    const { mutate, set } = await mountSection()
    fireEvent.click(screen.getByText(en.add))
    const pick = await screen.findByLabelText<HTMLSelectElement>(en.provider)
    expect([...pick.options].map(option => option.value)).toEqual(['anthropic', 'broken', 'plain'])
    expect(pick.value).toBe('anthropic')
    fireEvent.click(screen.getByRole('button', { name: en.addWithoutKey }))
    // A dormant profile has no endpoint anywhere: the pi-ai placeholder
    // falls back to the provider-default wording.
    fireEvent.click(screen.getByText(en.customized))
    expect(screen.getByLabelText<HTMLInputElement>(en.baseUrl).placeholder).toBe(en.baseUrlDefault)
    const addKey = screen.getByLabelText<HTMLInputElement>(en.keyInput)
    expect(addKey.placeholder).toBe(en.keyPlaceholderNative)
    fireEvent.change(addKey, { target: { value: 'sk-ant' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-pi-ai',
      [{ op: 'set', path: ['providers', 'anthropic', 'apiKeyEnv'], value: 'ANTHROPIC_API_KEY' }],
      0,
    ])
    await waitFor(() => { expect(set).toHaveBeenCalledWith('ANTHROPIC_API_KEY', 'sk-ant') })
  })

  it('filters a long provider list in the add card, always keeping the chosen route', async () => {
    const scripted = scriptedFace()
    const many = Array.from({ length: 10 }, (_, index) => {
      const id = `route-${String(index).padStart(2, '0')}`
      return { provider: id, displayName: `Vendor ${String(index).padStart(2, '0')}`, settingsNs: 'llm-pi-ai', settingsPath: ['providers', id] }
    })
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk(many))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    const pick = await screen.findByLabelText<HTMLSelectElement>(en.provider)
    expect(pick.options).toHaveLength(10)
    const search = screen.getByRole('searchbox', { name: en.onboardingSearchProviders })
    fireEvent.change(search, { target: { value: 'vendor 07' } })
    // The chosen route stays listed so the control never shows a value it does not offer.
    expect([...pick.options].map(option => option.value)).toEqual(['route-00', 'route-07'])
    fireEvent.change(search, { target: { value: '  ' } })
    expect(pick.options).toHaveLength(10)
    fireEvent.change(search, { target: { value: 'ROUTE-03' } })
    expect([...pick.options].map(option => option.value)).toEqual(['route-00', 'route-03'])
  })

  it('offers no provider filter while the list is short', async () => {
    await mountSection()
    fireEvent.click(screen.getByText(en.add))
    await screen.findByLabelText(en.provider)
    expect(screen.queryByRole('searchbox', { name: en.onboardingSearchProviders })).toBeNull()
  })

  it('keeps pi-ai provider-native authentication when no key is entered', async () => {
    const { mutate, set } = await mountSection()
    fireEvent.click(screen.getByText(en.add))
    await screen.findByLabelText(en.provider)
    fireEvent.click(screen.getByRole('button', { name: en.addWithoutKey }))
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(mutate).toHaveBeenCalledOnce() })
    expect(mutate.mock.calls[0]).toEqual([
      'llm-pi-ai',
      [{ op: 'set', path: ['providers', 'anthropic'], value: {} }],
      0,
    ])
    expect(set).not.toHaveBeenCalled()
  })

  it('retries only the credential after refreshed settings already committed', async () => {
    const committed = wireNamespaces()[2]!
    const afterSettings: SettingsNamespaceView = {
      ...committed,
      value: { providers: {
        ...(committed.value as { providers: object }).providers,
        anthropic: { apiKeyEnv: 'ANTHROPIC_API_KEY' },
      } },
      user: { providers: {
        ...(committed.user as { providers: object }).providers,
        anthropic: { apiKeyEnv: 'ANTHROPIC_API_KEY' },
      } },
      revision: 1,
    }
    const mutate = vi.fn(() => Promise.resolve(remoteOk(afterSettings)))
    const set = vi.fn()
      .mockResolvedValueOnce(remoteFail('credential store unavailable'))
      .mockResolvedValueOnce(remoteOk(undefined))
    const { face, controller, mirror } = await mountSection({ mutate, set })
    fireEvent.click(screen.getByText(en.add))
    await screen.findByLabelText(en.provider)
    fireEvent.click(screen.getByRole('button', { name: en.addWithoutKey }))
    fireEvent.change(screen.getByLabelText<HTMLInputElement>(en.keyInput), { target: { value: 'sk-ant' } })
    fireEvent.click(screen.getByText(en.apply))
    await screen.findByText('credential store unavailable')
    expect(mutate).toHaveBeenCalledOnce()
    face.settings.describe.mockResolvedValue(remoteOk({
      writable: true,
      hasDocument: false,
      namespaces: wireNamespaces().map(namespace => namespace.ns === 'llm-pi-ai' ? afterSettings : namespace),
    }))
    // The refreshed settings answer reaches the page through the mirror's own
    // refresh (the document commit's invalidation in production).
    await act(async () => {
      await mirror.load()
      await controller.load()
    })
    expect(controller.store.getSnapshot().namespaces.get('llm-pi-ai')?.revision).toBe(1)
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(set).toHaveBeenCalledTimes(2) })
    expect(mutate).toHaveBeenCalledOnce()
    expect(set).toHaveBeenLastCalledWith('ANTHROPIC_API_KEY', 'sk-ant')
  })

  it('switches the add card target and degrades unknown or broken targets loudly', async () => {
    await mountSection()
    fireEvent.click(screen.getByText(en.add))
    const pick = await screen.findByLabelText<HTMLSelectElement>(en.provider)
    fireEvent.change(pick, { target: { value: 'broken' } })
    fireEvent.click(screen.getByRole('button', { name: en.addWithoutKey }))
    await screen.findByText(/unresolvable settings path/)
    fireEvent.change(pick, { target: { value: 'plain' } })
    await waitFor(() => {
      expect(screen.getAllByText(content => content.includes(en.advancedHint)).length).toBeGreaterThan(0)
    })
    // The hint-only card cannot apply anything, and offers no key field.
    expect(screen.getByText<HTMLButtonElement>(en.apply).disabled).toBe(true)
    expect(screen.queryAllByLabelText(en.keyInput)).toHaveLength(0)
  })

  it('surfaces a rejected settings write and never stores the key after it', async () => {
    const { set } = await mountSection({
      mutate: vi.fn(() => Promise.resolve(remoteFail('llm-pi-ai: unknown pi-ai provider "bogus"', 'settings/rejected'))),
    })
    fireEvent.click(screen.getByText(en.add))
    await screen.findByLabelText(en.provider)
    fireEvent.click(screen.getByRole('button', { name: en.addWithoutKey }))
    fireEvent.change(screen.getByLabelText<HTMLInputElement>(en.keyInput), { target: { value: 'sk-x' } })
    fireEvent.click(screen.getByText(en.apply))
    await screen.findByText(/unknown pi-ai provider/)
    expect(set).not.toHaveBeenCalled()
  })

  it('renders the card without the stored-key hint when the credential probe is refused', async () => {
    const { face } = scriptedFace()
    face.credentials.describe = vi.fn(() => Promise.resolve(remoteFail('no credential provider')))
    const controller = new ModelsSettingsStore(ctxWith(face), settingsSchema, new SettingsDescribeMirror(ctxWith(face)))
    await controller.load()
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face)}
      schema={settingsSchema}
      t={t}
      renderSlot={() => null}
    />)
    const key = await screen.findByLabelText<HTMLInputElement>(en.keyInput)
    expect(key.placeholder).toBe(en.keyPlaceholder)
  })

  it('tells the user to reopen when another writer moved the namespace first', async () => {
    // The stale-draft overwrite: two tabs open the same card, the other saves,
    // and this one must be refused rather than replay its opening snapshot.
    const { set } = await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteFail('changed since it was read', 'settings/conflict'))),
    })
    fireEvent.click(screen.getByText(en.customized))
    fireEvent.change(screen.getByLabelText<HTMLInputElement>(en.baseUrl), { target: { value: 'https://mine' } })
    fireEvent.click(screen.getByText(en.apply))
    await screen.findByText(en.conflict)
    // The guide explains a refused profile, not a concurrent edit.
    expect(screen.queryByRole('link', { name: en.modelsGuide })).toBeNull()
    expect(set).not.toHaveBeenCalled()
  })

  it('keeps the card usable after a refused write', async () => {
    await mountDeepSeekCard({
      mutate: vi.fn(() => Promise.resolve(remoteFail('the host refused', 'settings/rejected'))),
    })
    fireEvent.click(screen.getByText(en.customized))
    fireEvent.change(screen.getByLabelText<HTMLInputElement>(en.baseUrl), { target: { value: 'https://next' } })
    expect(document.querySelector('[data-footer-note]')).toBeNull()
    fireEvent.click(screen.getByText(en.apply))
    await screen.findByText('the host refused')
    expect(screen.queryByRole('link', { name: en.modelsGuide })).toBeNull()
    // The card names the state its stylesheet reads to keep a focused field
    // clear of the taller footer.
    expect(screen.getByText('the host refused').closest('[data-footer-note]')).not.toBeNull()
    // Not stuck in `applying…`: the finally cleared busy, so Apply is live again.
    expect(screen.getByText(en.apply)).toBeTruthy()
  })

  it('surfaces a shadowed credential write on the card', async () => {
    await mountFirstRun({
      set: vi.fn(() => Promise.resolve(remoteFail('credentials: DEEPSEEK_API_KEY is shadowed by the read-only environment'))),
    })
    const key = screen.getByLabelText<HTMLInputElement>(en.keyInput)
    fireEvent.change(key, { target: { value: 'sk-live' } })
    fireEvent.click(screen.getByText(en.apply))
    await screen.findByText(/shadowed by the read-only environment/)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('locks the key input when the launch environment provides the credential', async () => {
    const { face } = await mountSection()
    face.credentials.describe.mockImplementation((refs: string[]) => Promise.resolve(remoteOk(
      Object.fromEntries(refs.map(ref => [ref, {
        configured: ref === 'OPENAI_API_KEY', source: 'env', writable: false,
      }])),
    )))
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.editProvider) }))
    await screen.findByText(en.keyEnvLocked)
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    expect(screen.queryByRole('button', { name: en.keyReplace })).toBeNull()
  })

  it('keeps a failed credential describe silent and the input usable', async () => {
    const { face, set } = await mountSection()
    face.credentials.describe.mockImplementation(() => Promise.resolve(remoteFail('down', 'gateway/internal')))
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.editProvider) }))
    const editorKey = await screen.findByLabelText<HTMLInputElement>(en.keyInput)
    expect(editorKey.placeholder).toBe(en.keyPlaceholderNative)
    fireEvent.change(editorKey, { target: { value: 'sk-live' } })
    fireEvent.click(screen.getByText(en.apply))
    await waitFor(() => { expect(set).toHaveBeenCalledTimes(1) })
  })

  it('requires confirmation before removing a user-added provider', async () => {
    const { mutate, unset } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.removeProvider) }))
    const dialog = screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) })
    expect(dialog.textContent).toContain(openaiCopy(en.deleteDescriptionWithCredential))
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: en.cancel }))
    expect(unset).not.toHaveBeenCalled()
    expect(mutate).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: en.cancel }))
    expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
    expect(mutate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.removeProvider) }))
    fireEvent.click(within(screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) }))
      .getByRole('button', { name: en.close }))
    expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
    expect(mutate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.removeProvider) }))
    fireEvent.click(within(screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) }))
      .getByRole('button', { name: openaiCopy(en.deleteConfirm) }))
    await waitFor(() => { expect(unset).toHaveBeenCalledWith('OPENAI_API_KEY') })
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(1) })
    expect(unset.mock.invocationCallOrder[0]).toBeLessThan(mutate.mock.invocationCallOrder[0] as number)
    expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
    expect(mutate.mock.calls[0]).toEqual([
      'llm-pi-ai',
      [{ op: 'unset', path: ['providers', 'openai'] }],
      undefined,
    ])
  })

  it('blocks duplicate deletion while the confirmed removal is pending', async () => {
    let resolveRemoval!: (response: { ok: true; value: SettingsNamespaceView }) => void
    const mutate = vi.fn(() => new Promise<{ ok: true; value: SettingsNamespaceView }>((resolve) => {
      resolveRemoval = resolve
    }))
    await mountSection({ mutate })
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.removeProvider) }))
    const dialog = screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) })
    const confirm = within(dialog).getByRole<HTMLButtonElement>('button', { name: openaiCopy(en.deleteConfirm) })
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => { expect(mutate).toHaveBeenCalledOnce() })
    expect(confirm.disabled).toBe(true)
    expect(within(dialog).getByRole<HTMLButtonElement>('button', { name: en.cancel }).disabled).toBe(true)
    expect(within(dialog).getByRole('button', { name: openaiCopy(en.deleting) })).toBe(confirm)
    fireEvent.click(within(dialog).getByRole('button', { name: en.close }))
    expect(screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBe(dialog)
    expect(mutate).toHaveBeenCalledOnce()
    await act(async () => { resolveRemoval(remoteOk(wireNamespaces()[2]!)) })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
    })
  })

  it('renders the load failure with a retry control', async () => {
    const face = scriptedFace()
    face.face.llm.listProviders.mockResolvedValue(remoteFail('directory down', 'gateway/internal'))
    const controller = new ModelsSettingsStore(
      ctxWith(face.face), settingsSchema, new SettingsDescribeMirror(ctxWith(face.face)))
    await controller.load()
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face.face)}
      schema={settingsSchema}
      t={t}
      renderSlot={() => null}
    />)
    expect(screen.getByText(/directory down/)).toBeTruthy()
    fireEvent.click(screen.getByText(en.retry))
    await waitFor(() => { expect(screen.queryByText(/directory down/)).toBeNull() })
  })

  it('shows the read-only notice and disables mutations for a read-only provider', async () => {
    const { face } = await mountSection()
    face.settings.describe.mockImplementation(() => Promise.resolve(remoteOk({
      writable: false,
      hasDocument: false,
      namespaces: wireNamespaces(),
    })))
    const controller = new ModelsSettingsStore(ctxWith(face), settingsSchema, new SettingsDescribeMirror(ctxWith(face)))
    await controller.load()
    cleanup()
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face)}
      schema={settingsSchema}
      t={t}
      renderSlot={() => null}
    />)
    expect(screen.getByText(en.readOnly)).toBeTruthy()
    expect(screen.getAllByText<HTMLButtonElement>(en.remove).every(button => button.disabled)).toBe(true)
    expect(screen.getByText<HTMLButtonElement>(en.add).disabled).toBe(true)
  })

  it('makes an open row the editing surface under its own name, closed by its own cancel', async () => {
    const { mutate } = await mountSection()
    const row = screen.getByRole('button', { name: deepSeekCopy(en.editProvider) }).closest('li')!
    expect(row.className).not.toContain('rowCardOpen')
    expect(within(row).queryByText('deepseek-official')).toBeNull()

    fireEvent.click(within(row).getByRole('button', { name: deepSeekCopy(en.editProvider) }))
    // The row head names the card and the route id its settings are stored
    // under, so the editor adds no title of its own and the row no second Edit.
    expect(row.className).toContain('rowCardOpen')
    expect(within(row).getAllByText('DeepSeek')).toHaveLength(1)
    expect(within(row).getByText('deepseek-official').className).toContain('editorRoute')
    expect(within(row).getByLabelText(en.keyInput)).toBeTruthy()
    expect(within(row).queryByRole('button', { name: deepSeekCopy(en.editProvider) })).toBeNull()

    fireEvent.click(within(row).getByText(en.cancel))
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    expect(row.className).not.toContain('rowCardOpen')
    expect(within(row).queryByText('deepseek-official')).toBeNull()
    expect(within(row).getByRole('button', { name: deepSeekCopy(en.editProvider) })).toBeTruthy()
    expect(mutate).not.toHaveBeenCalled()
  })

  it('names an open row once when its route id is its name, and keeps its remove action', async () => {
    await mountSection()
    const row = screen.getByRole('button', { name: openaiCopy(en.editProvider) }).closest('li')!
    fireEvent.click(within(row).getByRole('button', { name: openaiCopy(en.editProvider) }))
    expect(await within(row).findByRole('button', { name: en.keyReplace })).toBeTruthy()
    expect(within(row).getAllByText('openai')).toHaveLength(1)
    expect(within(row).queryByRole('button', { name: openaiCopy(en.editProvider) })).toBeNull()
    expect(within(row).getByRole('button', { name: openaiCopy(en.removeProvider) })).toBeTruthy()
  })

  it('folds the model list and the advanced settings without discarding what they hold', async () => {
    await mountDeepSeekCard()
    const models = screen.getByRole('button', { name: en.models })
    const advanced = screen.getByRole('button', { name: en.customized })
    // The list starts in view. The advanced fields start folded: mounted, but
    // out of reach of the pointer, the keyboard and assistive technology.
    expect(models.getAttribute('aria-expanded')).toBe('true')
    expect(advanced.getAttribute('aria-expanded')).toBe('false')
    const url = screen.getByLabelText<HTMLInputElement>(en.baseUrl)
    expect(screen.queryByRole('textbox', { name: en.baseUrl })).toBeNull()

    fireEvent.click(advanced)
    expect(advanced.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('textbox', { name: en.baseUrl })).toBe(url)
    fireEvent.change(url, { target: { value: 'https://kept.example' } })
    fireEvent.click(advanced)
    expect(advanced.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('textbox', { name: en.baseUrl })).toBeNull()
    expect(url.value).toBe('https://kept.example')

    // An unfolded row and its typed text stay as they were under a folded list.
    expandRow(1)
    fireEvent.change(screen.getByLabelText(`${en.contextWindow} 1`), { target: { value: 'half typed' } })
    fireEvent.click(models)
    expect(models.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('textbox', { name: `${en.contextWindow} 1` })).toBeNull()
    expect(screen.queryByRole('button', { name: en.addModel })).toBeNull()
    fireEvent.click(models)
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: `${en.contextWindow} 1` }).value).toBe('half typed')
    expect(screen.getByRole('button', { name: en.addModel })).toBeTruthy()
  })

  it('points a fold heading\'s chevron right while folded and down while unfolded', async () => {
    await mountDeepSeekCard()
    const chevron = (title: string): string | null | undefined =>
      screen.getByRole('button', { name: title }).querySelector('[data-icon]')?.getAttribute('data-icon')
    // The chevron adds nothing to the heading's name, which stays the title.
    expect(chevron(en.models)).toBe('dsw-icon-chevron-down-outline-regular')
    expect(chevron(en.customized)).toBe('dsw-icon-chevron-right-outline-regular')
    fireEvent.click(screen.getByRole('button', { name: en.models }))
    fireEvent.click(screen.getByRole('button', { name: en.customized }))
    expect(chevron(en.models)).toBe('dsw-icon-chevron-right-outline-regular')
    expect(chevron(en.customized)).toBe('dsw-icon-chevron-down-outline-regular')
  })

  it('keeps the model list of the create card in view under a heading that does not fold', async () => {
    await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    const panel = within(screen.getByRole('tabpanel', { name: en.addCustom }))
    const list = within(panel.getByRole('region', { name: en.models }))
    expect(list.getByText(en.models)).toBeTruthy()
    expect(list.queryByRole('button', { name: en.models })).toBeNull()
    expect(list.getByRole('button', { name: en.addModel })).toBeTruthy()
  })

  it('seats the provider-card extension above the editor in the setup card and the add card', async () => {
    const { view, controller, face } = await mountFirstRun()
    view.unmount()
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face)}
      schema={settingsSchema}
      t={t}
      renderSlot={name => name === 'settings.models.provider-card' ? <span data-testid="provider-card-seat" /> : null}
    />)
    const precedes = (first: Element, second: Element): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0

    const setupKey = screen.getByLabelText(en.keyInput)
    expect(precedes(within(setupKey.closest('li')!).getByTestId('provider-card-seat'), setupKey)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: en.add }))
    const panel = within(screen.getByRole('tabpanel', { name: en.addCatalog }))
    const seat = panel.getByTestId('provider-card-seat')
    // Below the provider it describes, above the fields that edit it.
    expect(precedes(panel.getByLabelText(en.provider), seat)).toBe(true)
    expect(precedes(seat, panel.getByLabelText(en.keyInput))).toBe(true)
  })

  it('opens the add card on the catalog mode with both modes offered', async () => {
    await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    const modes = screen.getByRole('tablist', { name: en.addMode })
    expect(within(modes).getByRole('tab', { name: en.addCatalog }).getAttribute('aria-selected')).toBe('true')
    expect(within(modes).getByRole('tab', { name: en.addCustom }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getByText(en.addCatalogHint)).toBeTruthy()
    expect(screen.queryByText(en.addCustomHint)).toBeNull()
    expect(screen.getByRole('combobox', { name: en.provider })).toBeTruthy()
    // The custom panel is mounted but hidden, so its fields are not reachable.
    expect(screen.queryByRole('textbox', { name: en.customRoute })).toBeNull()
  })

  it('switches between the modes without losing either draft', async () => {
    await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.change(screen.getByLabelText(en.keyInput), { target: { value: 'sk-catalog' } })

    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    expect(screen.getByText(en.addCustomHint)).toBeTruthy()
    expect(screen.queryByText(en.addCatalogHint)).toBeNull()
    expect(screen.queryByRole('combobox', { name: en.provider })).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: en.customRoute }), { target: { value: 'acme' } })

    // Both panels stay mounted from here on, so the shown one is queried by name.
    fireEvent.click(screen.getByRole('tab', { name: en.addCatalog }))
    const catalog = screen.getByRole('tabpanel', { name: en.addCatalog })
    expect(within(catalog).getByLabelText<HTMLInputElement>(en.keyInput).value).toBe('sk-catalog')
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: en.customRoute }).value).toBe('acme')
  })

  it('opens on the custom mode when every catalog provider is already configured', async () => {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
      { provider: 'deepseek-official', displayName: 'DeepSeek', settingsNs: 'llm-deepseek', settingsPath: [] },
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'] },
    ]))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    const catalog = screen.getByRole<HTMLButtonElement>('tab', { name: en.addCatalog })
    expect(catalog.disabled).toBe(true)
    expect(screen.getByRole('tab', { name: en.addCustom }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('textbox', { name: en.customRoute })).toBeTruthy()
  })

  it('shows the custom form alone when no directory row can be adopted', async () => {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([]))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('combobox', { name: en.provider })).toBeNull()
    expect(screen.getByRole('textbox', { name: en.customRoute })).toBeTruthy()
  })

  it('disables the add action when neither mode can proceed', async () => {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'] },
    ]))
    // A pi-ai schema naming no protocol leaves nothing to declare either.
    const protocolless = JSON.parse(JSON.stringify(
      Schema.object({ providers: Schema.dict(Schema.object({})) }).toJSON(),
    )) as JsonValue
    scripted.face.settings.describe.mockResolvedValue(remoteOk({
      writable: true, hasDocument: false,
      namespaces: wireNamespaces().map(view => view.ns === 'llm-pi-ai' ? { ...view, schema: protocolless } : view),
    }))
    await mountFace(scripted)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: en.add }).disabled).toBe(true)
  })

  it('shows the custom panel when a refresh drops every configurable row mid-card', async () => {
    const { face, controller } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.getByRole('combobox', { name: en.provider })).toBeTruthy()
    // The directory empties while the card is open: the only mode left is the
    // custom one, whose panel was never visited.
    face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([]))
    await act(async () => { await controller.load() })
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByRole('textbox', { name: en.customRoute })).toBeTruthy()
  })

  it('picks a catalog target when the catalog becomes addable after the card opened', async () => {
    const scripted = scriptedFace()
    const exhausted = [
      { provider: 'deepseek-official', displayName: 'DeepSeek', settingsNs: 'llm-deepseek', settingsPath: [] },
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'] },
    ]
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk(exhausted))
    const { controller } = await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.getByRole<HTMLButtonElement>('tab', { name: en.addCatalog }).disabled).toBe(true)
    // A dormant route appears (another client deleted its profile, say).
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
      ...exhausted,
      { provider: 'anthropic', displayName: 'anthropic', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'anthropic'] },
    ]))
    await act(async () => { await controller.load() })
    const catalog = screen.getByRole<HTMLButtonElement>('tab', { name: en.addCatalog })
    expect(catalog.disabled).toBe(false)
    fireEvent.click(catalog)
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: en.provider }).value).toBe('anthropic')
    expect(within(screen.getByRole('tabpanel', { name: en.addCatalog })).getByLabelText(en.keyInput)).toBeTruthy()
  })

  it('drops the custom panel when the pi-ai namespace disappears mid-card', async () => {
    const { face, controller, mirror } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    expect(screen.getByRole('textbox', { name: en.customRoute })).toBeTruthy()
    face.settings.describe.mockResolvedValue(remoteOk({
      writable: true, hasDocument: false,
      namespaces: wireNamespaces().filter(view => view.ns !== 'llm-pi-ai'),
    }))
    // A namespace change reaches the page through the mirror's own refresh.
    await act(async () => {
      await mirror.load()
      await controller.load()
    })
    // Nothing can be declared any more, so the form is gone rather than left
    // to create a route the Host would refuse; the catalog form stands alone.
    expect(screen.queryByRole('textbox', { name: en.customRoute })).toBeNull()
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByRole('combobox', { name: en.provider })).toBeTruthy()
  })

  it('forgets the catalog target when the custom form closes, so a later refresh opens no row editor', async () => {
    const { face, controller, mirror } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: en.provider }).value).toBe('anthropic')
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    fireEvent.click(within(screen.getByRole('tabpanel', { name: en.addCustom })).getByText(en.cancel))
    expect(screen.queryByRole('tablist')).toBeNull()
    // The draft's provider gets configured elsewhere: its row must arrive closed.
    const withAnthropic = (layer: unknown): JsonValue => ({
      providers: { ...(layer as { providers: object }).providers, anthropic: { apiKeyEnv: 'ANTHROPIC_API_KEY' } },
    })
    face.settings.describe.mockResolvedValue(remoteOk({
      writable: true, hasDocument: false,
      namespaces: wireNamespaces().map(view => view.ns === 'llm-pi-ai'
        ? { ...view, value: withAnthropic(view.value), user: withAnthropic(view.user) }
        : view),
    }))
    await act(async () => {
      await mirror.load()
      await controller.load()
    })
    expect(screen.getByRole('button', { name: providerCopy(en.editProvider, { provider: 'anthropic', displayName: 'anthropic' }) })).toBeTruthy()
    expect(screen.queryAllByLabelText(en.keyInput)).toHaveLength(0)
  })

  it('locks the mode switch while the catalog form has a write in flight', async () => {
    let settle: (() => void) | undefined
    const pending = new Promise<void>((resolve) => { settle = resolve })
    const providerNamespace = wireNamespaces().find(view => view.ns === 'llm-pi-ai')!
    const mutate = vi.fn(() => pending.then(() => remoteOk(providerNamespace)))
    const scripted = scriptedFace({ mutate })
    scripted.face.llm.discoverModels.mockResolvedValue(remoteOk([{ id: 'claude-slow' }]))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.change(screen.getByLabelText(en.keyInput), { target: { value: 'sk-slow' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: 'claude-slow' }))
    fireEvent.click(screen.getByRole('button', { name: en.addProviderStart }))
    await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('tab', { name: en.addCustom }).disabled).toBe(true) })
    expect(screen.getByRole<HTMLButtonElement>('tab', { name: en.addCatalog }).disabled).toBe(true)
    await act(async () => { settle!(); await pending })
    // The write closes the card once it lands; nothing was switched underneath it.
    await waitFor(() => { expect(screen.queryByRole('tablist')).toBeNull() })
    expect(mutate).toHaveBeenCalledOnce()
  })

  it('adds a catalog provider by pasting the key and choosing from the models it lists', async () => {
    const providerNamespace = wireNamespaces().find(view => view.ns === 'llm-pi-ai')!
    const mutate = vi.fn((_ns: string, _ops: unknown) => Promise.resolve(remoteOk(providerNamespace)))
    const scripted = scriptedFace({ mutate })
    scripted.face.llm.discoverModels.mockResolvedValue(remoteOk([{ id: 'claude-a' }, { id: 'claude-b' }]))
    const { set } = await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    // No disclosure to open and no fetch button: the key alone starts the lookup.
    expect(screen.queryByText(en.customized)).toBeNull()
    expect(screen.queryByRole('button', { name: en.fetchModels })).toBeNull()
    fireEvent.change(screen.getByLabelText(en.keyInput), { target: { value: 'sk-ant' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: 'claude-b' }))
    fireEvent.click(screen.getByRole('button', { name: en.addProviderStart }))
    await waitFor(() => { expect(set).toHaveBeenCalledWith('ANTHROPIC_API_KEY', 'sk-ant') })
    expect(mutate).toHaveBeenCalledOnce()
    const [, ops] = mutate.mock.calls[0]!
    expect(ops).toEqual([{
      op: 'set',
      path: ['providers', 'anthropic'],
      value: { apiKeyEnv: 'ANTHROPIC_API_KEY', models: [{ id: 'claude-b' }] },
    }])
    await waitFor(() => { expect(screen.queryByRole('tablist')).toBeNull() })
  })

  it('closes the catalog add card on cancel without writing anything', async () => {
    const { mutate, set } = await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    expect(screen.queryByLabelText(en.keyInput)).toBeNull()
    expect(mutate).not.toHaveBeenCalled()
    expect(set).not.toHaveBeenCalled()
  })

  it('locks the mode switch while the custom form is asking the endpoint for models', async () => {
    const scripted = scriptedFace()
    let settle: (() => void) | undefined
    const pending = new Promise<void>((resolve) => { settle = resolve })
    scripted.face.llm.discoverModels.mockImplementation(() => pending.then(() => remoteOk([])))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    const custom = within(screen.getByRole('tabpanel', { name: en.addCustom }))
    fireEvent.change(custom.getByRole('textbox', { name: en.baseUrl }), { target: { value: 'https://acme.test/v1' } })
    fireEvent.click(custom.getByRole('button', { name: en.fetchModels }))
    await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('tab', { name: en.addCatalog }).disabled).toBe(true) })
    await act(async () => { settle!(); await pending })
    await waitFor(() => { expect(screen.getByRole<HTMLButtonElement>('tab', { name: en.addCatalog }).disabled).toBe(false) })
  })

  it('pairs each tab with its panel through ids', async () => {
    await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    const catalogTab = screen.getByRole('tab', { name: en.addCatalog })
    const catalogPanel = screen.getByRole('tabpanel', { name: en.addCatalog })
    expect(catalogTab.getAttribute('aria-controls')).toBe(catalogPanel.id)
    expect(catalogPanel.getAttribute('aria-labelledby')).toBe(catalogTab.id)
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    const customTab = screen.getByRole('tab', { name: en.addCustom })
    const customPanel = screen.getByRole('tabpanel', { name: en.addCustom })
    expect(customTab.getAttribute('aria-controls')).toBe(customPanel.id)
    expect(customPanel.getAttribute('aria-labelledby')).toBe(customTab.id)
  })

  it('titles a single-mode card with its mode instead of leaving an orphan tabpanel', async () => {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([]))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('tabpanel')).toBeNull()
    expect(screen.getByText(en.addCustom)).toBeTruthy()
    expect(screen.getByRole('textbox', { name: en.customRoute })).toBeTruthy()
  })

  it('explains a locked mode through its hover title', async () => {
    const scripted = scriptedFace()
    scripted.face.llm.listConfigurableProviders.mockResolvedValue(remoteOk([
      { provider: 'openai', displayName: 'openai', settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'] },
    ]))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.getByRole('tab', { name: en.addCatalog }).getAttribute('title')).toBe(en.addCatalogExhausted)
    expect(screen.getByRole('tab', { name: en.addCustom }).getAttribute('title')).toBeNull()
  })

  it('explains a mode with no protocol to declare through its hover title', async () => {
    const scripted = scriptedFace()
    const protocolless = JSON.parse(JSON.stringify(
      Schema.object({ providers: Schema.dict(Schema.object({})) }).toJSON(),
    )) as JsonValue
    scripted.face.settings.describe.mockResolvedValue(remoteOk({
      writable: true, hasDocument: false,
      namespaces: wireNamespaces().map(view => view.ns === 'llm-pi-ai' ? { ...view, schema: protocolless } : view),
    }))
    await mountFace(scripted)
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    expect(screen.getByRole('tab', { name: en.addCustom }).getAttribute('title')).toBe(en.addCustomUnavailable)
    expect(screen.getByRole('tab', { name: en.addCatalog }).getAttribute('title')).toBeNull()
  })

  it('collapses the add card from the custom mode on cancel', async () => {
    await mountSection()
    fireEvent.click(screen.getByRole('button', { name: en.add }))
    fireEvent.click(screen.getByRole('tab', { name: en.addCustom }))
    fireEvent.click(within(screen.getByRole('tabpanel', { name: en.addCustom })).getByText(en.cancel))
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.getByRole('button', { name: en.add })).toBeTruthy()
  })

  it('cancels the add card back to the add button', async () => {
    await mountSection()
    fireEvent.click(screen.getByText(en.add))
    await screen.findByLabelText(en.provider)
    fireEvent.click(screen.getByText(en.cancel))
    await screen.findByText(en.add)
    expect(screen.queryByLabelText(en.provider)).toBeNull()
  })

  it('collapses the setup card on cancel without disturbing another open card', async () => {
    // The regression: the setup card shared the row/add/declare close handler,
    // so cancelling it discarded the add card's draft while staying open itself.
    await mountFirstRun()
    expect(screen.getAllByLabelText(en.keyInput)).toHaveLength(1)
    fireEvent.click(screen.getByText(en.add))
    await screen.findByLabelText(en.provider)
    expect(screen.getAllByLabelText(en.keyInput)).toHaveLength(2)

    // The setup card is the first one on the page, above the add block.
    fireEvent.click(screen.getAllByText(en.cancel)[0] as HTMLElement)
    // The add card kept its draft…
    expect(screen.getByLabelText(en.provider)).toBeTruthy()
    // …and DeepSeek collapsed to an ordinary row that words its missing key.
    expect(screen.getAllByLabelText(en.keyInput)).toHaveLength(1)
    expect(screen.getAllByText(en.credentialMissing)
      .some(mark => mark.closest('li')?.textContent?.includes('DeepSeek') === true)).toBe(true)
    // Its card reopens through Edit, which closes the add card as any row does.
    fireEvent.click(screen.getByRole('button', { name: deepSeekCopy(en.editProvider) }))
    expect(screen.getAllByLabelText(en.keyInput)).toHaveLength(1)
    expect(screen.queryByLabelText(en.provider)).toBeNull()
  })

  it('loads on first render of an idle controller', async () => {
    const { face } = scriptedFace()
    const controller = new ModelsSettingsStore(ctxWith(face), settingsSchema, new SettingsDescribeMirror(ctxWith(face)))
    render(<ModelsSection
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
      operations={operationsWith(face)}
      schema={settingsSchema}
      t={t}
      renderSlot={() => null}
    />)
    await screen.findByText('DeepSeek')
  })

  it('removes by unsetting the profile path, never by rebuilding the section', async () => {
    // The page only needs to name the profile path; rebuilding the section
    // would widen the write for no benefit.
    const { face, mutate, controller } = await mountSection()
    await removeProviderProfile(
      operationsWith(face),
      controller,
      { settingsNs: 'llm-plain', settingsPath: ['ghost-profile'] },
    )
    expect(mutate.mock.calls[0]).toEqual([
      'llm-plain',
      [{ op: 'unset', path: ['ghost-profile'] }],
      undefined,
    ])
  })

  it('keeps the snapshot untouched and reports the message when a removal write is refused', async () => {
    const { face, controller } = await mountSection({
      mutate: vi.fn(() => Promise.resolve(remoteFail('read-only', 'settings/rejected'))),
    })
    const before = controller.store.getSnapshot().rows
    const failure = await removeProviderProfile(
      operationsWith(face),
      controller,
      { settingsNs: 'llm-pi-ai', settingsPath: ['providers', 'openai'] },
    )
    expect(failure).toBe('read-only')
    expect(controller.store.getSnapshot().rows).toBe(before)
  })

  it('keeps a failed identified deletion recoverable in its confirmation dialog', async () => {
    const mutate = vi.fn()
      .mockResolvedValueOnce(remoteFail('the host refused', 'settings/rejected'))
      .mockResolvedValueOnce(remoteOk(wireNamespaces()[2]!))
    const { unset } = await mountSection({ mutate })
    fireEvent.click(screen.getByRole('button', { name: openaiCopy(en.removeProvider) }))
    const dialog = screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) })
    const confirm = within(dialog).getByRole('button', { name: openaiCopy(en.deleteConfirm) })
    fireEvent.click(confirm)
    await within(dialog).findByText('the host refused')
    expect(screen.getByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBe(dialog)
    expect(unset).toHaveBeenCalledOnce()
    expect(mutate).toHaveBeenCalledOnce()

    fireEvent.click(confirm)
    await waitFor(() => { expect(unset).toHaveBeenCalledTimes(2) })
    await waitFor(() => { expect(mutate).toHaveBeenCalledTimes(2) })
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: openaiCopy(en.deleteTitle) })).toBeNull()
    })
  })

  it('retains credentials that are not identified as page-managed', async () => {
    const { unset, mutate } = await mountSection()
    const target = { provider: 'zombie', displayName: 'zombie' }
    fireEvent.click(screen.getByRole('button', { name: providerCopy(en.removeProvider, target) }))
    const dialog = screen.getByRole('dialog', { name: providerCopy(en.deleteTitle, target) })
    expect(dialog.textContent).toContain(providerCopy(en.deleteDescription, target))
    fireEvent.click(within(dialog).getByRole('button', { name: providerCopy(en.deleteConfirm, target) }))
    await waitFor(() => { expect(mutate).toHaveBeenCalledOnce() })
    expect(unset).not.toHaveBeenCalled()
    expect(mutate.mock.calls[0]).toEqual([
      'llm-pi-ai',
      [{ op: 'unset', path: ['providers', 'zombie'] }],
      undefined,
    ])
  })

  it('does not remove provider settings when its managed credential removal is refused', async () => {
    const { face, controller, mutate } = await mountSection({
      unset: vi.fn(() => Promise.resolve(remoteFail('credential is read-only'))),
    })
    const failure = await removeProviderProfile(
      operationsWith(face),
      controller,
      {
        settingsNs: 'llm-pi-ai',
        settingsPath: ['providers', 'openai'],
        credentialRef: 'OPENAI_API_KEY',
      },
    )
    expect(failure).toBe('credential is read-only')
    expect(mutate).not.toHaveBeenCalled()
  })

})

describe('apiKeyFailure', () => {
  it('treats a blank field as no failure — it means keep the stored key', () => {
    expect(apiKeyFailure('')).toBeUndefined()
  })

  it.each([
    ['a printable-ASCII key', 'sk-0123456789'],
    ['a padded key, which the caller trims', '  sk-abc  '],
    ['the printable-ASCII boundary characters', '!~'],
    ['a hyphenated key carrying an equals sign', 'sk-ABC=xyz'],
    ['an all-upper-case key ending in base64 padding', 'ABCD=='],
    ['an all-upper-case key ending in one padding character', 'MNOPQRST='],
  ])('accepts %s', (_label, draft) => {
    expect(apiKeyFailure(draft)).toBeUndefined()
  })

  it.each([
    ['spaces', '   '],
    ['a tab', '\t'],
  ])('fails a field holding only %s instead of silently dropping it', (_label, draft) => {
    expect(apiKeyFailure(draft)).toBe('keyBlank')
  })

  it.each([
    ['an emoji', 'sk-\u{1F600}'],
    ['CJK text', 'sk-你好'],
    ['full-width punctuation', 'sk-abc，'],
    ['an interior space', 'sk-abc def'],
    ['a C0 control character', 'sk-abc\x01'],
    ['a latin-1 character', 'sk-café'],
  ])('fails %s as illegal characters', (_label, draft) => {
    expect(apiKeyFailure(draft)).toBe('keyIllegalCharacters')
  })

  it.each([
    ['a pasted environment line', 'DEEPSEEK_API_KEY=sk-abc'],
    ['double quotes', '"sk-abc"'],
    ['single quotes', '\'sk-abc\''],
    ['backticks', '`sk-abc`'],
  ])('fails %s as a format failure', (_label, draft) => {
    expect(apiKeyFailure(draft)).toBe('keyIllegalCharacters')
  })

  it('needs a matching closing quote before it calls a value wrapped', () => {
    // A lone quote and an unbalanced one are legal printable ASCII, so the
    // heuristic leaves them alone rather than guessing at a paste error.
    expect(apiKeyFailure('"')).toBeUndefined()
    expect(apiKeyFailure('"a')).toBeUndefined()
  })
})

it.each([es, el, fr])('keeps capacity examples in translated validation messages parseable', (dictionary) => {
  for (const [key, examples] of [
    ['modelContextInvalid', ['131072', '256K', '1M']],
    ['modelMaxTokensInvalid', ['8192', '64K', '1M']],
  ] as const) {
    for (const example of examples) {
      const token = dictionary[key].match(new RegExp(`(?<![0-9])${example}(?![0-9A-Za-z])`, 'u'))?.[0]
      expect(token, dictionary[key]).toBe(example)
      expect(parseCapacity(token!)).toBeGreaterThan(0)
    }
  }
})
