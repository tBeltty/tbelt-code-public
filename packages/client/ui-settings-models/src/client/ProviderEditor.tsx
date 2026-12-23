/**
 * Edits one provider through field-level settings mutations so unshown configuration survives. Keep keys
 * write-only and leave a new pi-ai profile without a key reference when the user supplies no key. Reveal
 * and focus the first invalid field before any write.
 * @see [Editing a provider](../../README.md#editing-a-provider)
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type {
  CredentialInfo, SettingsNamespaceView, SettingsPathOpView,
} from '@deepseek-ai/dsh-api-remotes/client'
import { profileOps, providerKeyRef } from '@deepseek-ai/dsh-presentation-settings'
import {
  DeepSeekModelsEditor, modelDrafts, validateDeepSeekModels,
} from './DeepSeekModelsEditor.tsx'
import type { DeepSeekModelsValidationFailure } from './DeepSeekModelsEditor.tsx'
import { SecretKeyInput, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { apiKeyFailure } from './apiKey.ts'
import { keyLabels } from './key-labels.ts'
import { EditorFooter } from './EditorFooter.tsx'
import { FoldSection } from './FoldSection.tsx'
import { ModelListEditor } from './ModelListEditor.tsx'
import { validateReasoningEfforts } from './ModelReasoningEfforts.tsx'
import type { ReasoningEffortsFailure } from './ModelReasoningEfforts.tsx'
import { protocolChoices, reasoningLevelChoices } from './store.ts'
import { useInvalidFocus } from './useInvalidFocus.ts'
import { protocolLabel } from './protocol-label.ts'
import { protocolNeedsKey, protocolReasoningLevels } from './protocol-rules.ts'
import type { ModelsOperations } from './operations.ts'
import type { SettingsSchemaOperations } from './schema-operations.ts'
import type { en } from './locales.ts'
import { ModelsGuideLink } from './ModelsGuideLink.tsx'
import { RetryPolicyEditor, retryPolicyDefaults, retryPolicyFailure } from './RetryPolicyEditor.tsx'
import styles from './ModelsSection.module.css'

/** Quiet period after the last keystroke before the typed key is checked. */
const KEY_CHECK_DELAY_MS = 500

/** Per-adapter-family curated field sets (unknown namespaces get the hint alone). */
type EditorLayout = 'deepseek' | 'pi-ai' | 'unknown'

/** Why a save stopped. */
interface SaveFailure {
  /** Text shown in the card's notes. */
  message: string
  /** Whether the settings write refused the profile, which the models guide explains how to correct. */
  refused?: true
}



/** Props of {@link ProviderEditor}. */
export interface ProviderEditorProps {
  /** Provider route id. */
  provider: string
  /** Display name for the card title. */
  displayName: string
  /** Hide the title row: the add card renders its own provider select, and a provider row its own name. */
  hideTitle?: boolean
  /**
   * Whether the adapter reports this route as hand-declared — absent from its
   * installed catalog. Such a route carries its own wire protocol, chosen when
   * it was created and editable here for the same reason; a catalog route's
   * models each carry theirs, so a route-level protocol there could only
   * override every one of them and the card does not offer it.
   */
  declared?: boolean
  /** Endpoint the route uses when its profile sets no `baseURL`; shown as the field's placeholder. */
  defaultBaseURL?: string
  /** Environment variable that already authenticates the route; named under the key field. */
  nativeEnv?: string
  /** Variables that can hold the route's key, in the order they are read; listed beside the key field. */
  keyEnv?: readonly string[]
  /** The Host did not report the state of every variable the route's native authentication reads. */
  keyEnvUnchecked?: true
  /** Variables the provider builds its endpoint from; shown while neither the profile nor the adapter names one. */
  baseURLEnv?: readonly string[]
  /** The owning namespace view (schema, layers, secrets). */
  namespace: SettingsNamespaceView
  /**
   * Namespace of the adapter that serves the route, when it is not `namespace`: a pi-ai provider row holds its
   * profile in a namespace of its own, beside its adapter's.
   */
  adapterNs?: string
  /** Settings-owned synchronous schema and immutable path operations. */
  schema: SettingsSchemaOperations
  /** Path from the section root to this provider's profile. */
  settingsPath: readonly string[]
  /** The Host operations this card writes and interrogates through. */
  operations: ModelsOperations
  /** Section copy. */
  t: (key: keyof typeof en) => string
  /** Disable writes (read-only settings provider). */
  readOnly: boolean
  /** Render only the credential field and actions, without provider settings. */
  credentialOnly?: boolean
  /** Require a newly entered credential before this editor can submit. */
  credentialRequired?: boolean
  /** Give the credential field initial focus when this editor mounts. */
  autoFocusCredential?: boolean
  /** Override the dismiss action copy. */
  cancelLabelKey?: keyof typeof en
  /** Override the idle commit action copy. */
  submitLabelKey?: keyof typeof en
  /** Override the in-flight commit action copy. */
  submitBusyLabelKey?: keyof typeof en
  /** Close the editor; `changed` reports whether an Apply committed. */
  onClose: (changed: boolean) => void
  /** Called on a credential form submission before the save starts. */
  onSubmitCredential?: () => void
  /**
   * Called once per change with whether the apply or the model list's
   * endpoint interrogation is in flight, so the owner can hold its surface
   * still.
   */
  onBusyChange?: (busy: boolean) => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** A user-section subtree as a plain draft object (absent → empty). */
function draftAt(
  schema: SettingsSchemaOperations,
  namespace: SettingsNamespaceView,
  path: readonly string[],
): Record<string, unknown> {
  const subtree = schema.getPath(namespace.user, path)
  if (typeof subtree !== 'object' || subtree === null || Array.isArray(subtree)) return {}
  return structuredClone(subtree) as Record<string, unknown>
}

/** The minimal path ops carrying `after` over `before`; see `profileOps` in the shared presenter. */
export const pathOps: typeof profileOps = profileOps

/** The editor layout the serving adapter's namespace selects. */
function layoutOf(ns: string): EditorLayout {
  if (ns === 'llm-deepseek') return 'deepseek'
  if (ns === 'llm-pi-ai') return 'pi-ai'
  return 'unknown'
}

/**
 * The credential reference this profile resolves keys through.
 * @param schema - settings schema operations.
 * @param namespace - the owning namespace view.
 * @param path - path from the section root to the profile.
 * @param provider - provider route id, used to derive a reference the profile does not name.
 * @returns the profile's `apiKeyEnv`, or the conventional `<ROUTE>_API_KEY`.
 */
export function refFor(
  schema: SettingsSchemaOperations,
  namespace: SettingsNamespaceView,
  path: readonly string[],
  provider: string,
): string {
  return providerKeyRef(schema.getPath(namespace.value, path), provider)
}

/**
 * Render one provider's editing card.
 * @param props - the addressed profile plus wire faces and copy.
 * @returns the editor card.
 */
export function ProviderEditor(props: ProviderEditorProps): ReactNode {
  const { namespace, schema, settingsPath, operations, t } = props
  const [draft, setDraft] = useState<Record<string, unknown>>(() => {
    const loaded = draftAt(schema, namespace, settingsPath)
    const policy = loaded['retryPolicy']
    // A stored retry policy without a mode edits under the mode it inherits;
    // the draft names it so a saved policy always carries one.
    if (!isRecord(policy) || policy['mode'] !== undefined) return loaded
    const path = [...settingsPath, 'retryPolicy']
    const node = schema.nodeAtPath(schema.rehydrate(namespace.schema), path)
    /* v8 ignore next -- a stored retryPolicy implies the schema declares one */
    if (node === undefined) return loaded
    const { mode } = retryPolicyDefaults(schema, node, schema.getPath(namespace.base, path))
    return { ...loaded, retryPolicy: { ...policy, mode } }
  })
  const [keyDraft, setKeyDraft] = useState('')
  const [keyState, setKeyState] = useState<CredentialInfo | undefined>(undefined)
  const [keyUnread, setKeyUnread] = useState(false)
  const [busy, setBusy] = useState(false)
  const [listBusy, setListBusy] = useState(false)
  const { onBusyChange, onClose } = props
  useEffect(() => { onBusyChange?.(busy || listBusy) }, [busy, listBusy, onBusyChange])
  const [failure, setFailure] = useState<SaveFailure | undefined>(undefined)
  const [customizedOpen, setCustomizedOpen] = useState(false)
  /** Refused saves so far, and whether the last one found the required key missing. */
  const [refused, setRefused] = useState({ attempt: 0, keyMissing: false })
  const card = useInvalidFocus(refused.attempt)
  // A settings success advances both retry baselines immediately. Keeping the
  // derived fields in the draft prevents a pushed namespace refresh from
  // turning them into deletions when the following credential write is retried.
  const [committedOriginal, setCommittedOriginal] = useState<unknown>(
    () => schema.getPath(namespace.user, settingsPath),
  )
  const [expectedRevision, setExpectedRevision] = useState(() => namespace.revision)
  const root = useMemo(() => schema.rehydrate(namespace.schema), [namespace.schema, schema])
  const node = useMemo(() => schema.nodeAtPath(root, settingsPath), [root, schema, settingsPath])
  const fallback = schema.getPath(namespace.value, settingsPath)
  const disabled = props.readOnly || busy
  const adapterNs = props.adapterNs ?? namespace.ns
  const layout = layoutOf(adapterNs)
  const keyRef = refFor(schema, namespace, settingsPath, props.provider)
  // The same schema read the create card makes, so the choices offered here
  // and there cannot drift apart: both come from the adapter's own `Config`.
  // Only the pi-ai layout has a per-route protocol for the read to find, and
  // it rehydrates the whole section schema, so the other layouts skip it.
  const protocols = useMemo(
    () => layout === 'pi-ai' ? protocolChoices(namespace, settingsPath, schema) : [],
    [layout, namespace, settingsPath, schema],
  )

  useEffect(() => {
    let stale = false
    setKeyState(undefined)
    setKeyUnread(false)
    // The key state is a hint, not a precondition for editing: after a
    // refused describe the card says that the key was not checked.
    void operations.describeCredential(keyRef).then((described) => {
      if (stale) return
      setKeyState(described)
      setKeyUnread(described === undefined)
    })
    return () => { stale = true }
  }, [operations, keyRef])

  const stringAt = (source: unknown, key: string): string | undefined => {
    const value = schema.getPath(source, [key])
    return typeof value === 'string' && value.trim().length > 0 ? value : undefined
  }
  const setField = (key: string, next: string | undefined): void => {
    // A value of nothing but whitespace is cleared, not stored: `stringAt`
    // already reports it as absent, so the field would otherwise render empty
    // while the draft still carried the spaces into `cordis.patch.yml`, where
    // both adapters would accept that non-empty string as a real value.
    const value = next === undefined || next.trim().length === 0 ? undefined : next
    setDraft(current => value === undefined
      ? schema.deletePath(current, [key])
      : schema.setPath(current, [key], value))
  }

  // The model list is validated by the same per-row checker for both families,
  // so a bad row is named by its position rather than by a blanket message.
  // Every pi-ai route's rows edit reasoning levels, catalog and hand-declared
  // alike: the adapter resolves a row's `reasoningEfforts` the same way on
  // both, so the levels are read and the declarations checked for both.
  const schemaReasoningLevels = useMemo(
    () => layout === 'pi-ai' ? reasoningLevelChoices(namespace, settingsPath, schema) : [],
    [layout, namespace, settingsPath, schema],
  )
  // What the form currently shows, which is what an interrogation must ask and
  // what decides the protocol's own constraints: an edited-but-unsaved protocol.
  const probeApi = stringAt(draft, 'api') ?? stringAt(fallback, 'api')
  const reasoning = protocolReasoningLevels(probeApi, schemaReasoningLevels)
  const editsReasoning = reasoning.levels.length > 0
  const validateModels = (value: unknown): DeepSeekModelsValidationFailure | ReasoningEffortsFailure | undefined =>
    validateDeepSeekModels(value)
    ?? (editsReasoning ? validateReasoningEfforts(value, reasoning.levelsOnly ? reasoning.levels : undefined) : undefined)
  // Inherited models are checked too where the protocol narrows their levels:
  // switching an inherited route's protocol must not write a route its own models break.
  const modelFailure = validateModels(schema.getPath(draft, ['models'])
    ?? (reasoning.levelsOnly ? schema.getPath(fallback, ['models']) : undefined))
  const retryNode = useMemo(
    () => layout === 'unknown' ? undefined : schema.nodeAtPath(root, [...settingsPath, 'retryPolicy']),
    [layout, root, schema, settingsPath],
  )
  const retryDefaults = retryNode === undefined
    ? undefined
    : retryPolicyDefaults(schema, retryNode, schema.getPath(namespace.base, [...settingsPath, 'retryPolicy']))
  const retryFailure = retryNode === undefined || retryDefaults === undefined || props.credentialOnly === true
    ? undefined
    : retryPolicyFailure(schema, retryNode, schema.getPath(draft, ['retryPolicy']), retryDefaults, t)
  const keyFailure = apiKeyFailure(keyDraft)
  // A typed key for a catalog route is checked against the provider while the
  // user is still on the card, as first-run setup does. The result only warns:
  // a provider that is unreachable from here may still accept the key later.
  const [keyCheck, setKeyCheck] = useState<
    { kind: 'idle' } | { kind: 'checking' } | { kind: 'refused'; message: string }
  >({ kind: 'idle' })
  const checkedKey = layout === 'pi-ai' && props.declared !== true && props.credentialOnly !== true
    && keyFailure === undefined && keyDraft.trim().length > 0
    ? keyDraft.trim()
    : undefined
  useEffect(() => {
    if (checkedKey === undefined) {
      setKeyCheck({ kind: 'idle' })
      return
    }
    let current = true
    setKeyCheck({ kind: 'checking' })
    const timer = setTimeout(() => {
      void operations.discoverModels(adapterNs, { provider: props.provider, apiKey: checkedKey, live: true })
        .then((answer) => {
          if (!current) return
          if (answer.kind === 'refused' && answer.code === 'INVALID_CREDENTIAL') {
            setKeyCheck({ kind: 'refused', message: t('onboardingKeyRejected') })
          }
          else if (answer.kind === 'refused' && answer.code === 'QUOTA') {
            setKeyCheck({ kind: 'refused', message: t('onboardingKeyQuota') })
          }
          else setKeyCheck({ kind: 'idle' })
        })
    }, KEY_CHECK_DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [checkedKey, adapterNs, operations, props.provider, t])
  // What a probe or a write must carry: the typed key with paste whitespace
  // removed. A blank field yields an empty string, which both call sites read
  // as "no key supplied" rather than as a key — that is how a card whose
  // provider already has a stored key is edited without re-entering it.
  const keyValue = keyDraft.trim()
  // A route whose protocol cannot authenticate without a key needs a key reference or a typed key.
  const protocolNeedsKeyHere = layout === 'pi-ai' && protocolNeedsKey(probeApi)
    && stringAt(draft, 'apiKeyEnv') === undefined && stringAt(fallback, 'apiKeyEnv') === undefined
  const protocolKeyMissing = protocolNeedsKeyHere && keyValue.length === 0
  const credentialRequiredFailure = (props.credentialRequired === true
    && keyDraft.length > 0 && keyValue.length === 0) || protocolKeyMissing
    ? 'keyRequired' as const
    : undefined
  const shownKeyFailure = credentialRequiredFailure ?? keyFailure
  const keyRequirementQuiet = protocolKeyMissing && !refused.keyMissing
  // An edited-but-unsaved endpoint, and a key typed but not yet stored.
  const probeBaseURL = stringAt(draft, 'baseURL') ?? stringAt(fallback, 'baseURL')
  const probe = {
    settingsNs: adapterNs,
    // Naming the route lets an adapter that already describes it answer from
    // its own registry — better metadata, no network call, no endpoint needed.
    provider: props.provider,
    ...probeBaseURL === undefined ? {} : { baseURL: probeBaseURL },
    ...probeApi === undefined ? {} : { api: probeApi },
    ...keyValue.length === 0 ? {} : { apiKey: keyValue },
  }
  /**
   * The write for this card, or a failure message. Every edit travels as
   * path ops against the STORED section: the draft comes from the redacted
   * descriptor, so a wholesale replace rebuilt from it could delete fields
   * outside the card. Ops name only the fields this card can see.
   */
  const applyOnce = async (): Promise<SaveFailure | undefined> => {
    const ns = namespace.ns
    // A pi-ai profile names the conventional reference only when this page is
    // about to store a key. Otherwise the provider keeps its native auth path.
    const next = layout === 'pi-ai' && stringAt(draft, 'apiKeyEnv') === undefined
      && stringAt(fallback, 'apiKeyEnv') === undefined && keyValue.length > 0
      ? schema.setPath(draft, ['apiKeyEnv'], keyRef)
      : draft
    if (props.credentialOnly !== true) {
      // The same checker refuses the save in the submit handler, so a card cannot reach this
      // with a bad row; it stays because the schema check below would refuse
      // the write with a message naming a path instead of the row, and because
      // nothing but this function decides what is written.
      const failure = validateModels(schema.getPath(next, ['models']))
      /* v8 ignore next 3 -- unreachable from the card: the same failure refuses the save before it reaches this */
      if (failure !== undefined) {
        return { message: `${t('model')} ${String(failure.index + 1)}: ${t(failure.key)}` }
      }
    }
    /* v8 ignore next -- apply is only reachable from the rendered card, which required a resolved node */
    if (props.credentialOnly !== true && node !== undefined && settingsPath.length === 0) {
      const sectionError = schema.validate(node, next)
      if (sectionError !== undefined) return { message: sectionError }
    }
    const materializesNativeProfile = layout === 'pi-ai'
      && fallback === undefined
      && committedOriginal === undefined
      && Object.keys(next).length === 0
    const ops: SettingsPathOpView[] = props.credentialOnly === true
      ? []
      : materializesNativeProfile
        ? [{ op: 'set', path: [...settingsPath], value: {} }]
        : pathOps(settingsPath, committedOriginal, next)
    if (ops.length > 0) {
      const written = await operations.writeSettings(ns, ops, expectedRevision)
      if (written.kind === 'conflict') return { message: t('conflict') }
      if (written.kind !== 'written') return { message: written.message, refused: true }
      setCommittedOriginal(schema.getPath(written.view.user, settingsPath))
      setExpectedRevision(written.view.revision)
      setDraft(next)
    }
    if (keyValue.length > 0) {
      const stored = await operations.storeCredential(keyRef, keyValue)
      if (stored !== undefined) return { message: stored }
    }
    setKeyDraft('')
    return undefined
  }

  const apply = async (): Promise<void> => {
    setBusy(true)
    setFailure(undefined)
    try {
      const failure = await applyOnce()
      if (failure !== undefined) {
        setFailure(failure)
        return
      }
      onClose(true)
    } finally {
      setBusy(false)
    }
  }

  const onCancel = useCallback((): void => { onClose(false) }, [onClose])

  const changeRetry = useCallback((next: Record<string, unknown> | undefined): void => {
    setDraft(current => next === undefined
      ? schema.deletePath(current, ['retryPolicy'])
      : schema.setPath(current, ['retryPolicy'], next))
  }, [schema])

  const submit = useCallback((): void => {
    if ((props.credentialOnly !== true && modelFailure !== undefined)
      || retryFailure !== undefined || shownKeyFailure !== undefined) {
      // The retry fields sit in a fold that may be closed; the model list unfolds its own rows.
      if (retryFailure !== undefined) setCustomizedOpen(true)
      setRefused({ attempt: refused.attempt + 1, keyMissing: protocolKeyMissing })
      return
    }
    props.onSubmitCredential?.()
    void apply()
  }, [
    apply, modelFailure, protocolKeyMissing, props.credentialOnly, props.onSubmitCredential, refused.attempt,
    retryFailure, shownKeyFailure,
  ])

  if (node === undefined) {
    // A directory entry addressing a position its schema cannot resolve is a
    // host-side inconsistency; showing it beats a blank card.
    return <p className={styles['error']}>{props.provider}: {props.t('settingsPathUnresolvable')}</p>
  }

  const keyLocked = keyState?.writable === false
  const { nativeEnv, keyEnv = [] } = props
  /** What the card knows about the key in use, while the field itself does not already say it. */
  const keyHint = (): string | undefined => {
    if (keyState?.configured === true || props.credentialRequired === true) return undefined
    if (nativeEnv !== undefined) return t('keyFromEnvironment').replace('{name}', () => nativeEnv)
    if (keyDraft.length > 0) return undefined
    if (keyUnread || props.keyEnvUnchecked === true) return t('keyUnchecked')
    const [first] = keyEnv
    return first === undefined || keyState === undefined ? undefined : t('keyEnvMissing').replace('{name}', () => first)
  }

  /**
   * The catalog beneath the user layer: what the composition entry pinned, or
   * else the schema default that `resolve` would supply. The effective value
   * cannot answer this — it still carries the stored override until the unset
   * is applied, so reading it would echo that override straight back the
   * moment reset drops it, leaving the rows unchanged until a reload.
   */
  const inheritedModels = (): unknown => {
    const pinned = schema.getPath(namespace.base, [...settingsPath, 'models'])
    return pinned ?? schema.nodeAtPath(root, [...settingsPath, 'models'])?.meta.default
  }

  /**
   * The curated fields of one known adapter family. The family arrives
   * narrowed so the per-family branches below are total: an unknown namespace
   * renders the hint instead and never reaches this body.
   */
  const curatedFields = (family: 'deepseek' | 'pi-ai'): ReactNode => {
    // What a hand-declared route names for itself and nothing else can supply.
    // A whole-section `llm-deepseek` profile is a composition fact with no
    // per-route identity for its schema to carry, hence the family test.
    const ownsIdentity = family === 'pi-ai' && props.declared === true
    const customModels = schema.getPath(draft, ['models'])
    const modelsOverridden = schema.hasPath(draft, ['models'])
    const models = modelDrafts(modelsOverridden ? customModels : inheritedModels())
    const defaultContextWindow = schema.getPath(fallback, ['defaultContextWindow'])
    const defaultMaxTokens = schema.getPath(fallback, ['maxTokens'])
    const defaultInput = schema.getPath(fallback, ['defaultInput'])
    const endpoint = stringAt(fallback, 'baseURL') ?? props.defaultBaseURL
    const endpointEnv = props.baseURLEnv ?? []
    const endpointHint = family === 'deepseek'
      ? t('deepSeekEndpointHint')
      : endpoint === undefined && endpointEnv.length > 0
        ? t('baseUrlEnvironment').replace('{names}', () => endpointEnv.join(', '))
        : undefined
    const hint = keyHint()
    /** What both family editors take: the rows, whose layer owns them, and the two writes. */
    const catalogProps = {
      models,
      overridden: modelsOverridden,
      t,
      disabled,
      attempt: refused.attempt,
      onChange: (next: Record<string, unknown>[]) => {
        setDraft(current => schema.setPath(current, ['models'], next))
      },
      onReset: () => { setDraft(current => schema.deletePath(current, ['models'])) },
    }
    return (
      <>
        <div className={styles['field']}>
          <span className={styles['fieldLabel']}>
            {t('keyInput')}
            {keyEnv.length === 0
              ? null
              : (
                <Tooltip label={t('keyEnvHelpText').replace('{names}', () => keyEnv.join(', '))} side="right" delayMs={0} focusDelayMs={0} portal openOnClick>
                  <button type="button" className={styles['helpButton']} aria-label={t('keyEnvHelp')}>?</button>
                </Tooltip>
              )}
          </span>
          <SecretKeyInput
            value={keyDraft}
            onChange={setKeyDraft}
            configured={keyState?.configured === true && props.credentialRequired !== true}
            lockedLabel={keyLocked ? t('keyEnvLocked') : undefined}
            labels={keyLabels(t, family === 'pi-ai' ? 'keyPlaceholderNative' : 'keyPlaceholder')}
            invalid={shownKeyFailure !== undefined && !keyRequirementQuiet}
            required={props.credentialRequired === true || protocolNeedsKeyHere}
            autoFocus={props.autoFocusCredential === true}
            disabled={disabled}
          />
          {hint === undefined ? null : <p className={styles['advancedHint']}>{hint}</p>}
          {/* A key the protocol requires is a requirement still to meet, and a fault once a save was refused for it. */}
          {shownKeyFailure !== undefined
            && <p className={styles[keyRequirementQuiet ? 'advancedHint' : 'error']}>{t(shownKeyFailure)}</p>}
          {keyCheck.kind === 'checking' ? <p className={styles['advancedHint']} role="status">{t('onboardingKeyChecking')}</p> : null}
          {keyCheck.kind === 'refused' ? <p className={styles['error']} role="alert">{keyCheck.message}</p> : null}
        </div>
        {props.credentialOnly !== true
          && (
            <>
              {/* Both families edit the same rows through the same contract; only
                  the extras differ — DeepSeek's inherited capacities, pi-ai's
                  endpoint interrogation. */}
              {family === 'deepseek'
                && (
                  <DeepSeekModelsEditor
                    {...catalogProps}
                    defaultContextWindow={typeof defaultContextWindow === 'number'
                      ? defaultContextWindow
                      : undefined}
                    defaultMaxTokens={typeof defaultMaxTokens === 'number' ? defaultMaxTokens : undefined}
                  />
                )}
              {family !== 'deepseek'
                && (
                  <ModelListEditor
                    {...catalogProps}
                    catalogProvider={props.declared === true ? undefined : props.provider}
                    reasoningLevels={reasoning.levels}
                    reasoningLevelsOnly={reasoning.levelsOnly}
                    defaultInput={Array.isArray(defaultInput) ? defaultInput : undefined}
                    probe={probe}
                    probeBlocked={shownKeyFailure}
                    operations={operations}
                    onBusyChange={setListBusy}
                  />
                )}
              <FoldSection title={t('customized')} open={customizedOpen} onToggle={setCustomizedOpen}>
                {/* The name and the protocol are the create card's two remaining
                    profile fields; a route the adapter ships defaults both from
                    its catalog entry and neither belongs on its card. */}
                {ownsIdentity
                  ? (
                    <div className={styles['field']}>
                      <span className={styles['fieldLabel']}>{t('customDisplayName')}</span>
                      <input
                        className={styles['input']}
                        type="text"
                        value={stringAt(draft, 'displayName') ?? ''}
                        // What this route is called the moment the field is
                        // cleared, which is the layer beneath the one this field
                        // edits: a `cordis.yml` may pin a name for a route the
                        // catalog does not ship, and only when nothing does is
                        // the answer the route id. Reading the effective value
                        // instead would echo the stored override back as the
                        // thing clearing restores.
                        placeholder={stringAt(schema.getPath(namespace.base, settingsPath), 'displayName')
                          ?? props.provider}
                        aria-label={t('customDisplayName')}
                        disabled={disabled}
                        onChange={(event) => { setField('displayName', event.target.value) }}
                      />
                    </div>
                  )
                  : null}
                <div className={styles['field']}>
                  <span className={styles['fieldLabel']}>{t('baseUrl')}</span>
                  <input
                    className={styles['input']}
                    type="text"
                    value={stringAt(draft, 'baseURL') ?? ''}
                    placeholder={family === 'deepseek'
                      ? t('deepSeekBaseUrl')
                      : endpoint ?? t('baseUrlDefault')}
                    aria-describedby={endpointHint === undefined ? undefined : `${props.provider}-endpoint-hint`}
                    aria-label={t('baseUrl')}
                    disabled={disabled}
                    onChange={(event) => {
                      setField('baseURL', event.target.value === '' ? undefined : event.target.value)
                    }}
                  />
                  {endpointHint === undefined ? null : <span id={`${props.provider}-endpoint-hint`} className={styles['advancedHint']}>{endpointHint}</span>}
                </div>
                {/* The protocol sits beside the endpoint it describes, as it does
                    on the create card. */}
                {ownsIdentity
                  ? (
                    <div className={styles['field']}>
                      <span className={styles['fieldLabel']}>{t('customApi')}</span>
                      <select
                        className={`${styles['input']} ${styles['selectInput']}`}
                        value={probeApi ?? ''}
                        aria-label={t('customApi')}
                        disabled={disabled}
                        onChange={(event) => { setField('api', event.target.value) }}
                      >
                        {/* A profile naming no protocol — hand-written into
                            cordis.patch.yml with no model to need one — selects
                            nothing rather than reading as if it had picked the
                            first choice. The option is named because a screen
                            reader announces it either way, and an empty one is
                            announced as a choice with no identity. */}
                        {probeApi === undefined ? <option value="">{t('customApiUnset')}</option> : null}
                        {protocols.map(choice => <option key={choice} value={choice}>{protocolLabel(t, choice)}</option>)}
                      </select>
                    </div>
                  )
                  : null}
                {retryDefaults === undefined
                  ? null
                  : (
                    <RetryPolicyEditor
                      policy={schema.getPath(draft, ['retryPolicy'])}
                      defaults={retryDefaults}
                      failure={retryFailure}
                      failureId={`${props.provider}-retry-failure`}
                      t={t}
                      disabled={disabled}
                      onChange={changeRetry}
                    />
                  )}
              </FoldSection>
            </>
          )}
      </>
    )
  }

  return (
    <div
      ref={card}
      className={props.credentialOnly === true ? styles['addBlock'] : styles['editor']}
      data-footer-note={failure !== undefined || undefined}
    >
      {props.hideTitle === true
        ? null
        : (
          <div className={styles['editorHeader']}>
            <span className={styles['editorTitle']}>{props.displayName}</span>
            {props.provider !== props.displayName
              ? <span className={styles['editorRoute']}>{props.provider}</span>
              : null}
          </div>
        )}
      {layout === 'unknown'
        ? <p className={styles['advancedHint']}>{`${t('advancedHint')} (${namespace.ns})`}</p>
        : curatedFields(layout)}
      <EditorFooter
        t={t}
        busy={busy}
        sticky={props.credentialOnly !== true}
        submitDisabled={disabled || layout === 'unknown'
          || (props.credentialRequired === true && keyValue.length === 0)}
        submitLabelKey={props.submitLabelKey ?? 'apply'}
        submitBusyLabelKey={props.submitBusyLabelKey ?? 'applying'}
        {...props.cancelLabelKey === undefined ? {} : { cancelLabelKey: props.cancelLabelKey }}
        onCancel={onCancel}
        onSubmit={submit}
      >
        {failure === undefined ? null : <p className={styles['error']}>{failure.message}</p>}
        {failure?.refused === true ? <ModelsGuideLink t={t} /> : null}
      </EditorFooter>
    </div>
  )
}
