/**
 * Models settings page store: one snapshot joining the configurable-provider
 * directory (`llm/listProviders` joined with `llm/listConfigurableProviders`),
 * the settings namespaces (shared settings mirror),
 * and the referenced credentials (`credentials/describe`). The host stays the
 * single fact source — every mutation writes through the wire and the page
 * re-renders from the next describe, pushed or refetched.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {
  CredentialInfo, SettingsNamespaceView,
} from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { deriveKeyRef, joinProviderDirectory } from '@deepseek-ai/dsh-presentation-settings'
import type { ProviderDirectoryEntry } from '@deepseek-ai/dsh-presentation-settings'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsDescribeFace } from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import type { SettingsSchemaOperations } from './schema-operations.ts'

/** Row id of the pi-ai adapter, whose `providers` dict holds the pi-ai routes that the page adds and edits. */
export const PI_AI_ADAPTER_NS = 'llm-pi-ai'

/**
 * Path of a route's profile in the pi-ai adapter's own form. Any route key
 * walks a dict schema to the same profile node, so the path names one that
 * cannot collide with a configured route.
 */
export const PI_AI_PROFILE_PATH: readonly string[] = ['providers', '\u0000probe']

/** Field names of an object form node, in a fixed order. */
function fieldsOf(node: unknown): string {
  return Object.keys((node as { dict?: Record<string, unknown> } | undefined)?.dict ?? {}).toSorted().join('\n')
}

/**
 * The namespace of the adapter that serves the routes of one settings
 * namespace: it selects the editor layout, keys the provider-card extension
 * seat, and is the namespace model discovery answers under. A namespace whose
 * whole form is the pi-ai adapter's profile form is a pi-ai provider row, a
 * plugin row beside the adapter's; every other route is configured in its
 * adapter's own row.
 * @param namespace - the view of the namespace that holds a route's profile.
 * @param piAi - the pi-ai adapter's namespace view, when it is mounted.
 * @param schema - settings schema operations.
 * @returns the serving adapter's namespace.
 */
export function adapterNsOf(
  namespace: SettingsNamespaceView,
  piAi: SettingsNamespaceView | undefined,
  schema: SettingsSchemaOperations,
): string {
  if (piAi === undefined || namespace.ns === piAi.ns) return namespace.ns
  const profile = fieldsOf(schema.nodeAtPath(schema.rehydrate(piAi.schema), PI_AI_PROFILE_PATH))
  return profile.length > 0 && fieldsOf(schema.rehydrate(namespace.schema)) === profile ? piAi.ns : namespace.ns
}

export { deriveKeyRef, joinProviderDirectory }
export type { ProviderDirectoryEntry }

/** One provider row the page renders. */
export interface ProviderRow {
  /** The directory entry (route id, display name, settings address, live state). */
  entry: ProviderDirectoryEntry
  /** Whether any layer configures this provider (its profile resolves). */
  configured: boolean
  /** Whether the user layer alone carries the profile (removal restores the base). */
  removable: boolean
  /** Namespace of the adapter that serves the route (see {@link adapterNsOf}). */
  adapterNs: string
  /** The credential reference the resolved profile names, when one does. */
  apiKeyEnv: string | undefined
  /** Credential state for {@link apiKeyEnv}, once described. */
  credential: CredentialInfo | undefined
  /**
   * Credential state for the page's derived `<ROUTE>_API_KEY`, described only
   * while the profile names no reference — the provider-card seat's
   * `keyConfigured` fact for dormant and keyless rows, matching the editor's
   * own derivation rule.
   */
  derivedCredential?: CredentialInfo
  /**
   * First environment variable the route's native authentication reads that
   * resolves, once described. Absent when the profile names its own reference,
   * the route reports no native authentication, or none of its variables resolves.
   */
  nativeEnv?: string
  /** Variables that can hold this route's key, in the order the adapter reads them; absent when the profile names its own reference. */
  keyEnv?: readonly string[]
  /** The Host did not report the state of every variable the route's native authentication reads. */
  keyEnvUnchecked?: true
}

/** The variables a route's native authentication reads, without the ones that only build its endpoint. */
function authenticationEnv(entry: ProviderDirectoryEntry): readonly string[] {
  return (entry.nativeAuth?.env ?? []).filter(ref => entry.baseURLEnv?.includes(ref) !== true)
}

/** Shared preference namespace used on both the Models and Plugins pages. */
export const AUXILIARY_NS = 'auxiliary-model'

type CatalogResult = { catalog: ModelCatalog } | { error: string }

/** The latest confirmed preferences and available models, or the catalog failure. */
export type AuxiliarySettings =
  | { catalog: ModelCatalog; namespace: SettingsNamespaceView }
  | { error: string }

/** Page snapshot. */
export interface ModelsSettingsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** Whole-load failure text; row-level write failures stay in the editor. */
  error: string | null
  /** Credential enrichment failure; provider/settings rows remain usable. */
  credentialError: string | null
  /** Whether the settings provider accepts writes. */
  writable: boolean
  /** Every configurable provider joined with its configured/credential state. */
  rows: readonly ProviderRow[]
  /** Configurable only in profiles serving auxiliary models. */
  auxiliary?: AuxiliarySettings
  /** Namespace views by ns, for the editor's schema/layers/secrets. */
  namespaces: ReadonlyMap<string, SettingsNamespaceView>
}

/**
 * The wire protocols a hand-declared route may name, read out of the owning
 * namespace's own schema. This stays a schema read rather than a wire field so
 * the choices the page offers cannot drift from the ones the adapter accepts:
 * both come from the same `Config`.
 * @param namespace - the namespace view whose schema declares the profile fields.
 * @param path - path from the namespace's root to the profile.
 * @param schema - settings schema operations.
 * @returns the protocol identifiers, or an empty list when the schema has none.
 */
export function protocolChoices(
  namespace: SettingsNamespaceView | undefined,
  path: readonly string[],
  schema: SettingsSchemaOperations,
): string[] {
  if (namespace === undefined) return []
  const node = schema.nodeAtPath(schema.rehydrate(namespace.schema), [...path, 'api'])
  const list = (node as { type?: string; list?: readonly { value?: unknown }[] } | undefined)
  if (list?.type !== 'union' || list.list === undefined) return []
  return list.list.map(entry => entry.value).filter((value): value is string => typeof value === 'string')
}

/**
 * The reasoning levels a pi-ai route's models may declare, read out of
 * the owning namespace's own schema for the same reason as
 * {@link protocolChoices}: the levels the page offers and the keys the
 * adapter accepts in `reasoningEfforts` come from the same `Config`.
 * @param namespace - the namespace view whose schema declares the profile fields.
 * @param path - path from the namespace's root to the profile.
 * @param schema - settings schema operations.
 * @returns the levels in the schema's escalation order, or an empty list when the schema has none.
 */
export function reasoningLevelChoices(
  namespace: SettingsNamespaceView | undefined,
  path: readonly string[],
  schema: SettingsSchemaOperations,
): string[] {
  if (namespace === undefined) return []
  const node = schema.nodeAtPath(schema.rehydrate(namespace.schema), [...path, 'models', '0', 'reasoningEfforts'])
  // `false | { [level]: value }`: the dict branch's key schema lists the levels.
  const branches = (node as { list?: readonly { type?: string; sKey?: unknown }[] } | undefined)?.list ?? []
  const keys = branches.find(branch => branch.type === 'dict')?.sKey as { list?: readonly { value?: unknown }[] } | undefined
  return (keys?.list ?? []).map(entry => entry.value).filter((value): value is string => typeof value === 'string')
}

/** The credential reference a resolved profile names (its `apiKeyEnv` field). */
function apiKeyEnvOf(
  namespace: SettingsNamespaceView | undefined,
  path: readonly string[],
  schema: SettingsSchemaOperations,
): string | undefined {
  if (namespace === undefined) return undefined
  const profile = schema.getPath(namespace.value, path)
  if (typeof profile !== 'object' || profile === null) return undefined
  const ref = (profile as { apiKeyEnv?: unknown }).apiKeyEnv
  return typeof ref === 'string' && ref.length > 0 ? ref : undefined
}

/** The models settings page controller (one per settings surface). */
export class ModelsSettingsStore {
  /** The snapshot the section renders from (uSES-safe store). */
  readonly store: SnapshotStore<ModelsSettingsState> = createSnapshotStore<ModelsSettingsState>({
    status: 'idle', error: null, credentialError: null, writable: false, rows: [], namespaces: new Map(),
  })

  /** Latest load wins; an older response never overwrites a newer one. */
  private generation = 0
  /** Callers follow the current refresh's outcome, including callers whose read was superseded. */
  private readonly pendingLoads = new Set<PromiseWithResolvers<void>>()

  /**
   * @param ctx - the page plugin's context, whose `remote:llm` and
   * `remote:credentials` namespaces carry the directory and credential reads.
   * @param schema - settings-owned schema and immutable path operations.
   * @param describeFace - the shared mirror's describe face (namespace views and writability).
   */
  constructor(
    private readonly ctx: ClientContext,
    readonly schema: SettingsSchemaOperations,
    private readonly describeFace: SettingsDescribeFace,
  ) {}

  /**
   * Resolve a plugin's label in the current UI language.
   * @param label - Localized name from the declaration.
   * @returns Name for the current locale.
   */
  slotLabel(label: NonNullable<ModelCatalog['auxiliarySlots']>[number]['label']): string {
    return this.ctx.locale.resolveText(label)
  }

  /**
   * Fold a confirmed change only while the mirrored namespace still has the edited revision.
   * @param previous - Snapshot used for the revision check.
   * @param saved - Host response to the write.
   */
  acceptWrite(previous: SettingsNamespaceView, saved: SettingsNamespaceView): void {
    const current = this.describeFace.getSnapshot().view?.namespaces.find(row => row.ns === previous.ns)
    if (current?.revision === previous.revision) this.describeFace.acceptView(saved)
    if (previous.ns === AUXILIARY_NS) this.updateAuxiliary(this.store.getSnapshot().auxiliary)
  }

  /**
   * Revalidate settings and model discovery together for both settings pages.
   * @returns The refresh failure, or null after both reads succeed.
   */
  async reloadAuxiliary(): Promise<string | null> {
    const [, result] = await Promise.all([this.describeFace.ensure({ refresh: true }), this.readCatalog(true)])
    if (this.describeFace.getSnapshot().error !== null) {
      const error = this.ctx.locale.bind('settings.models')('auxiliarySettingsFailed')
      this.store.update((s) => { if (s.auxiliary) s.auxiliary = { error } })
      return error
    }
    this.updateAuxiliary(result)
    return 'error' in result ? result.error : null
  }

  private async readCatalog(refresh = false): Promise<CatalogResult> {
    const directory = this.ctx.get('modelDirectories')
    if (directory) {
      if (refresh) await directory.refreshCatalog()
      const snapshot = await directory.readCatalog()
      if (snapshot.status === 'ready' && snapshot.value !== null) return { catalog: snapshot.value }
      return { error: this.ctx.locale.bind('settings.models')('loadFailed') }
    }
    const response = await this.ctx.remote.models.catalog()
    if (!response.ok) return { error: response.error.message }
    return { catalog: response.value }
  }

  /** Keep the provider join intact when only the auxiliary preferences change. */
  private updateAuxiliary(result: CatalogResult | undefined): void {
    const state = this.store.getSnapshot()
    if (state.status === 'idle') return
    this.store.update((s) => { this.publishNamespaces(s, new Map(state.namespaces), result) })
  }

  /** A write may have advanced the mirror while the page was waiting for credentials. */
  private publishNamespaces(
    state: ModelsSettingsState, namespaces: Map<string, SettingsNamespaceView>, result: CatalogResult | undefined,
  ): void {
    const { view } = this.describeFace.getSnapshot()
    const namespace = view?.namespaces.find(row => row.ns === AUXILIARY_NS)
    if (view) state.writable = view.writable
    if (namespace) namespaces.set(AUXILIARY_NS, namespace)
    else namespaces.delete(AUXILIARY_NS)
    state.namespaces = namespaces
    if (!namespace || !result) delete state.auxiliary
    else if ('error' in result) state.auxiliary = result
    else if (result.catalog.auxiliarySlots === undefined) delete state.auxiliary
    else state.auxiliary = { namespace, catalog: result.catalog }
  }

  /**
   * Refresh the whole page snapshot: the provider directory and the mirror's
   * settings answer in parallel, then one batched credential describe over
   * every referenced ref. Provider failure or absence of an initial settings
   * answer keeps the last good rows and surfaces an error; a failed settings
   * refresh reuses the mirror's held view. Concurrent callers resolve only
   * after the current refresh publishes its ready or error snapshot.
   * @returns resolution after the current snapshot is published.
   * @throws the current read's unexpected rejection; superseded rejections are ignored.
   */
  load(): Promise<void> {
    const pending = Promise.withResolvers<void>()
    this.pendingLoads.add(pending)
    const generation = ++this.generation
    void this.read(generation).then(
      () => { this.settleLoads(generation, (load) => { load.resolve() }) },
      (error: unknown) => { this.settleLoads(generation, (load) => { load.reject(error) }) },
    )
    return pending.promise
  }

  /** Publish one joined answer; stale answers leave the current refresh in charge. */
  private async read(generation: number): Promise<void> {
    this.store.update((s) => { s.status = 'loading'; s.error = null })
    const [registered, declared] = await Promise.all([
      this.ctx.remote.llm.listProviders(),
      this.ctx.remote.llm.listConfigurableProviders(),
      this.describeFace.ensure(),
    ])
    if (generation !== this.generation) return
    if (!registered.ok) { this.failLoad(registered.error.message); return }
    if (!declared.ok) { this.failLoad(declared.error.message); return }
    const mirrored = this.describeFace.getSnapshot()
    if (mirrored.view === undefined) {
      this.failLoad(mirrored.error ?? 'settings are unavailable in this browser')
      return
    }
    const providers = joinProviderDirectory(registered.value, declared.value)
    const views: readonly SettingsNamespaceView[] = mirrored.view.namespaces
    const namespaces = new Map(views.map(view => [view.ns, view]))
    const rows: ProviderRow[] = providers.map((entry) => {
      const namespace = namespaces.get(entry.settingsNs)
      const configured = namespace !== undefined
        && (entry.settingsPath.length === 0 || this.schema.getPath(namespace.value, entry.settingsPath) !== undefined)
      const removable = namespace !== undefined
        && entry.settingsPath.length > 0
        && this.schema.hasPath(namespace.user, entry.settingsPath)
        && !this.schema.hasPath(namespace.base, entry.settingsPath)
      return {
        entry,
        configured,
        removable,
        adapterNs: namespace === undefined ? entry.settingsNs : adapterNsOf(namespace, namespaces.get(PI_AI_ADAPTER_NS), this.schema),
        apiKeyEnv: apiKeyEnvOf(namespace, entry.settingsPath, this.schema),
        credential: undefined,
      }
    })
    const refs = [...new Set([
      ...rows.map(row => row.apiKeyEnv ?? deriveKeyRef(row.entry.provider)),
      ...rows.flatMap(row => row.entry.nativeAuth?.env ?? []),
    ])]
    const credentials: Record<string, CredentialInfo> = {}
    let credentialError: string | null = null
    // credentials.describe accepts at most 64 references per request.
    for (let index = 0; index < refs.length; index += 64) {
      const response = await this.ctx.remote.credentials.describe(refs.slice(index, index + 64))
      // Credential state is an enrichment for the Models page: a failure
      // degrades the badge instead of failing the load. The onboarding
      // projection below retains the failure distinction.
      if (response.ok) Object.assign(credentials, response.value)
      else { credentialError = response.error.message; break }
    }
    if (generation !== this.generation) return
    let result: CatalogResult | undefined
    if (namespaces.has(AUXILIARY_NS)) {
      result = await this.readCatalog()
      if (generation !== this.generation) return
    }
    this.store.update((s) => {
      s.status = 'ready'
      s.error = null
      s.credentialError = credentialError
      s.rows = rows.map((row) => {
        const named = row.apiKeyEnv === undefined ? undefined : credentials[row.apiKeyEnv]
        const derived = row.apiKeyEnv !== undefined ? undefined : credentials[deriveKeyRef(row.entry.provider)]
        // A profile that names its own reference opts out of native authentication.
        const native = row.apiKeyEnv === undefined ? authenticationEnv(row.entry) : []
        const nativeEnv = native.find(ref => credentials[ref]?.configured === true)
        const keyEnv = native.filter(ref => !/oauth/iu.test(ref))
        return {
          ...row,
          ...nativeEnv === undefined ? {} : { nativeEnv },
          ...keyEnv.length === 0 ? {} : { keyEnv },
          ...native.some(ref => credentials[ref] === undefined) ? { keyEnvUnchecked: true as const } : {},
          ...named === undefined ? {} : { credential: named },
          ...derived === undefined ? {} : { derivedCredential: derived },
        }
      })
      this.publishNamespaces(s, namespaces, result)
    })
  }

  /** Settle callers only while this read still owns the current refresh. */
  private settleLoads(generation: number, settle: (load: PromiseWithResolvers<void>) => void): void {
    if (generation !== this.generation) return
    const pending = [...this.pendingLoads]
    this.pendingLoads.clear()
    for (const load of pending) settle(load)
  }

  /** Publish the current joined read's failure text. */
  private failLoad(message: string): void {
    this.store.update((s) => {
      s.status = 'error'
      s.error = message
    })
  }
}

/**
 * Whether a joined row can serve model requests as it stands: the route is
 * registered with the adapter registry, and whatever credential its resolved
 * profile names is stored. A profile naming no reference authenticates through
 * the provider's own path (the Bedrock chain, Vertex ADC, a gateway that needs
 * nothing), as does a live route with no settings address at all, so neither
 * owes this page a key.
 * @param row - one joined provider row.
 * @returns whether the user already has this provider to talk to.
 */
export function providerUsable(row: ProviderRow): boolean {
  if (!row.entry.active) return false
  if (row.apiKeyEnv === undefined) return true
  return row.credential?.configured === true
}

/** First-run onboarding readiness derived only from the shared Models join. */
export type OnboardingReadiness =
  | { kind: 'loading' }
  | { kind: 'provider-ready' }
  | { kind: 'choose-provider' }
  | {
    kind: 'unavailable'
    reason: 'load-failed' | 'credentials-unavailable' | 'settings-read-only'
  }

/**
 * Project first-run readiness from the provider/settings/credential join used
 * by the Models page. The step exists to leave the user with a model to talk
 * to, so ANY usable provider ends it, model-agnostically — no route is
 * named or preferred. When none exists and settings are writable, the step
 * offers a provider picker. A read-only settings document cannot be repaired
 * by prompting, and a failed credential read leaves it unknown whether an active
 * route has its key, so both are reported as unavailable instead.
 * @param state - current shared Models join snapshot.
 * @returns the onboarding state without reading a parallel fact source.
 */
export function onboardingReadiness(state: ModelsSettingsState): OnboardingReadiness {
  if ((state.status === 'idle' || state.status === 'loading') && state.rows.length === 0) {
    return { kind: 'loading' }
  }
  if (state.status === 'error') {
    return {
      kind: 'unavailable',
      reason: 'load-failed',
    }
  }
  if (state.rows.some(providerUsable)) return { kind: 'provider-ready' }
  // The key an active route names may be stored; the failed read cannot tell.
  if (state.credentialError !== null
    && state.rows.some(row => row.entry.active && row.credential === undefined)) {
    return {
      kind: 'unavailable',
      reason: 'credentials-unavailable',
    }
  }
  if (!state.writable) {
    return {
      kind: 'unavailable',
      reason: 'settings-read-only',
    }
  }
  return { kind: 'choose-provider' }
}
