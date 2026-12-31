/**
 * The Host reads and writes the Models cards perform, as callbacks built in the
 * plugin body. Cards receive these instead of a context: the outcomes name what
 * a card renders — a stored view, a stale revision, a refusal message — so the
 * failure codes and Remote namespaces stay in the apply world.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {
  AuthorizationAttemptView, AuthorizationFlowView, CredentialInfo, LlmDiscoveredModel, LlmModelDiscoveryRequest,
  SettingsNamespaceView, SettingsPathOpView,
} from '@deepseek-ai/dsh-api-remotes/client'

/** What one namespace write answered. */
export type SettingsWriteOutcome =
  /** Committed; the view carries the stored user subtree and the new revision. */
  | { readonly kind: 'written'; readonly view: SettingsNamespaceView }
  /**
   * The stored revision moved after the card read it, so the draft is stale.
   * The message stays for callers that report the Host diagnostic as it is.
   */
  | { readonly kind: 'conflict'; readonly message: string }
  /** The gateway did not confirm whether the Host committed the change. */
  | { readonly kind: 'unconfirmed'; readonly message: string }
  /** The Host refused the mutation. */
  | { readonly kind: 'refused'; readonly message: string }

/** What one endpoint interrogation answered. */
export type ModelDiscoveryOutcome =
  /** The candidates the provider disclosed, in its own order. */
  | { readonly kind: 'found'; readonly models: readonly LlmDiscoveredModel[] }
  /**
   * The interrogation was refused, with the Host's own diagnostic and the
   * adapter's error code when it gave one (`INVALID_CREDENTIAL`, `QUOTA`).
   */
  | { readonly kind: 'refused'; readonly message: string; readonly code?: string }

/** What starting one browser sign-in answered. */
export type SignInStartOutcome =
  /** The attempt is running; poll it by its id. */
  | { readonly kind: 'started'; readonly attempt: AuthorizationAttemptView }
  /** The Host refused, with its own diagnostic. */
  | { readonly kind: 'refused'; readonly message: string }

/** The Host operations the Models page and its cards invoke. */
export interface ModelsOperations {
  /**
   * Read one credential reference's state.
   * @param ref - credential reference name.
   * @returns the state, or undefined when the reference is unknown or the read was refused.
   */
  describeCredential(ref: string): Promise<CredentialInfo | undefined>
  /**
   * Store one credential literal under its reference.
   * @param ref - credential reference name.
   * @param value - the literal to store.
   * @returns the refusal message, or undefined once stored.
   */
  storeCredential(ref: string, value: string): Promise<string | undefined>
  /**
   * Remove one credential reference (idempotent).
   * @param ref - credential reference name.
   * @returns the refusal message, or undefined once removed.
   */
  removeCredential(ref: string): Promise<string | undefined>
  /**
   * Apply path operations to one settings namespace.
   * @param ns - settings namespace identity.
   * @param ops - ordered path operations against the stored section, as the
   * wire takes them (the Remote signature owns the array).
   * @param expectedRevision - revision the draft was opened at, or undefined to write unfenced.
   * @returns the write outcome the card renders from.
   */
  writeSettings(
    ns: string,
    ops: SettingsPathOpView[],
    expectedRevision: number | undefined,
  ): Promise<SettingsWriteOutcome>
  /**
   * Ask a provider endpoint what models it serves.
   * @param settingsNs - namespace whose adapter family answers.
   * @param request - endpoint facts as the form currently shows them.
   * @returns the candidates, or the refusal.
   */
  discoverModels(settingsNs: string, request: LlmModelDiscoveryRequest): Promise<ModelDiscoveryOutcome>
  /**
   * Install one provider/model as the deployment-wide default, independent
   * of any Session. Called once a provider the page just created or unlocked
   * becomes the only usable one, so a fresh install reaches a working
   * default without a user opening a Session's own model picker first.
   * @param provider - registered provider route.
   * @param model - provider-owned model id.
   * @returns the refusal message, or undefined once saved.
   */
  setDefaultModel(provider: string, model: string): Promise<string | undefined>
  /**
   * List the browser sign-ins the installed providers offer.
   * @returns one flow per provider that can sign in; empty when the Host refused.
   */
  signInFlows(): Promise<readonly AuthorizationFlowView[]>
  /**
   * Start one browser sign-in.
   * @param key - flow key from {@link signInFlows}.
   * @param method - method id the flow offers.
   * @returns the running attempt, or the refusal.
   */
  beginSignIn(key: string, method: string): Promise<SignInStartOutcome>
  /**
   * Read one sign-in attempt's progress.
   * @param key - flow key.
   * @param id - attempt id from {@link beginSignIn}.
   * @returns the state, or undefined once the attempt was replaced or the read was refused.
   */
  readSignIn(key: string, id: string): Promise<AuthorizationAttemptView | undefined>
  /**
   * Answer the question a sign-in is waiting on.
   * @param key - flow key.
   * @param id - attempt id.
   * @param promptId - id of the question.
   * @param answer - the typed text or chosen option id; null declines.
   */
  answerSignIn(key: string, id: string, promptId: string, answer: string | null): Promise<void>
  /**
   * Withdraw the running sign-in for a flow.
   * @param key - flow key.
   */
  cancelSignIn(key: string): Promise<void>
}

/**
 * Bind the page's Host operations to the plugin's own Remote namespaces.
 * @param ctx - the page plugin's context, which declares `remote:authorization`,
 * `remote:credentials`, `remote:llm`, and `remote:settings` in its own `inject`.
 * @returns the callbacks the section and its cards are injected with.
 */
export function createModelsOperations(ctx: ClientContext): ModelsOperations {
  return {
    describeCredential: async (ref) => {
      const response = await ctx.remote.credentials.describe([ref])
      return response.ok ? response.value[ref] : undefined
    },
    storeCredential: async (ref, value) => {
      const response = await ctx.remote.credentials.set(ref, value)
      return response.ok ? undefined : response.error.message
    },
    removeCredential: async (ref) => {
      const response = await ctx.remote.credentials.unset(ref)
      return response.ok ? undefined : response.error.message
    },
    writeSettings: async (ns, ops, expectedRevision) => {
      const response = await ctx.remote.settings.mutate(ns, ops, expectedRevision)
      if (response.ok) return { kind: 'written', view: response.value }
      const { code, message } = response.error
      if (code === 'settings/conflict') return { kind: 'conflict', message }
      if (code === 'settings/rejected') return { kind: 'refused', message }
      return { kind: 'unconfirmed', message }
    },
    discoverModels: async (settingsNs, request) => {
      const response = await ctx.remote.llm.discoverModels(settingsNs, request)
      if (response.ok) return { kind: 'found', models: response.value }
      const { code, message, details } = response.error
      return code === 'llm/model-discovery-rejected' && details.code !== undefined
        ? { kind: 'refused', message, code: details.code }
        : { kind: 'refused', message }
    },
    setDefaultModel: async (provider, model) => {
      const response = await ctx.remote.session.setDefaultModel({ provider, model })
      return response.ok ? undefined : response.error.message
    },
    signInFlows: async () => {
      const response = await ctx.remote.authorization.flows()
      return response.ok ? response.value : []
    },
    beginSignIn: async (key, method) => {
      const response = await ctx.remote.authorization.begin(key, method)
      return response.ok
        ? { kind: 'started', attempt: response.value }
        : { kind: 'refused', message: response.error.message }
    },
    readSignIn: async (key, id) => {
      const response = await ctx.remote.authorization.read(key, id)
      return response.ok ? response.value : undefined
    },
    answerSignIn: async (key, id, promptId, answer) => {
      await ctx.remote.authorization.answer(key, id, promptId, answer)
    },
    cancelSignIn: async (key) => {
      await ctx.remote.authorization.cancel(key)
    },
  }
}
