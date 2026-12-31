/**
 * Shows confirmed credential state and opens provider editors in place. Keep visited add panels mounted so
 * switching preserves drafts. Prevent switching during a write or endpoint check so the initiating panel
 * receives the result.
 * @see [Adding and deleting providers](../../README.md#adding-and-deleting-providers)
 */

import { useCallback, useId, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Button, IconPlusOutlineRegular, Modal, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SettingsNamespaceView } from '@deepseek-ai/dsh-api-remotes/client'
// Type-only: pulls this package's SlotMap merge (the two Models child slots).
import type {} from './slot-contract.ts'
import { AuxiliaryModels, auxiliaryActions } from './AuxiliaryModels.tsx'
import { CustomProviderCard } from './CustomProviderCard.tsx'
import { LOCAL_PROVIDER_TEMPLATES } from './provider-templates.ts'
import type { ProviderTemplate } from './provider-templates.ts'
import { deriveKeyRef, PI_AI_ADAPTER_NS, PI_AI_PROFILE_PATH, protocolChoices, providerUsable, reasoningLevelChoices } from './store.ts'
import type { ModelsSettingsStore, ProviderRow } from './store.ts'
import type { ModelsOperations } from './operations.ts'
import type { SettingsSchemaOperations } from './schema-operations.ts'
import { OnboardingProviderSetup } from './OnboardingProviderSetup.tsx'
import { ProviderEditor, type ProviderEditorProps } from './ProviderEditor.tsx'
import { providerDisplayName } from './provider-names.ts'
import { ModelsGuideLink } from './ModelsGuideLink.tsx'
import type { en } from './locales.ts'
import styles from './ModelsSection.module.css'

/** Injected dependencies of {@link ModelsSection} (slot `inject`). */
export interface ModelsSectionInjected {
  /** The page store (loaded on mount, refreshed on pushed invalidations). */
  controller: ModelsSettingsStore
  hooks: {
    /** Page snapshot bound by the UI renderer as useSnapshot. */
    snapshot: ModelsSettingsStore['store']
  }
  /** The Host operations the section and its cards invoke. */
  operations: ModelsOperations
  /** Settings schema and immutable path callbacks. */
  schema: SettingsSchemaOperations
  /** Section copy. */
  t: (key: keyof typeof en) => string
}

/**
 * The two ways the add card gains a provider: adopt a directory row the
 * adapter already knows, or declare a route it does not.
 */
type AddMode = 'catalog' | 'custom'

/** The child slots this section declares and dispatches (see ./slot-contract.ts). */
type ModelsChildSlots = 'settings.models.provider-card' | 'settings.models.footer'

/** The child-slot dispatch function the renderer binds for the section. */
type ModelsRenderSlot = PropsRenderSlots<ModelsChildSlots>['renderSlot']

/**
 * Props delivered by the slot outlet: the inject face spread flat (the
 * renderer erases the share boundary at the render call) plus the child-slot
 * dispatch seat. The seat is required: the renderer binds it at the render
 * call itself — unlike the inject face it is never absent at runtime — and a
 * direct render that forgets it fails to compile instead of mounting nothing.
 */
export type ModelsSectionProps = Partial<InjectFace<ModelsSectionInjected>> & PropsRenderSlots<ModelsChildSlots>

type ModelsSectionFace = InjectFace<ModelsSectionInjected>

/** Provider identity shared by row actions and confirmation copy. */
export interface ProviderIdentity {
  /** Stable provider route id. */
  provider: string
  /** Human-facing provider name. */
  displayName: string
}

/** What the adapter and the Host report about a route, shown beside the editor's fields. */
type RouteFacts = Pick<ProviderEditorProps, 'defaultBaseURL' | 'baseURLEnv' | 'nativeEnv' | 'keyEnv' | 'keyEnvUnchecked'>

/** One existing row or dormant directory entry addressed by an editor action. */
interface EditorTarget extends ProviderIdentity, RouteFacts {
  settingsNs: string
  settingsPath: readonly string[]
  /** Writable credential identified under this page's conventional reference. */
  credentialRef?: string
  /** The adapter reports this route as one it does not ship (see {@link ProviderEditorProps.declared}). */
  declared?: boolean
}

/** A dormant directory row the add card can adopt, with its registered namespace. */
interface AddableRow {
  row: ProviderRow
  namespace: SettingsNamespaceView
}

/** The catalog draft the add card shows: its editor target and the namespace that takes the write. */
interface CatalogDraft {
  target: EditorTarget
  namespace: SettingsNamespaceView
}

/** The add card shows a provider filter once more routes than this can be added. */
const PROVIDER_SEARCH_FROM = 8

/**
 * Whether a directory entry matches the add card's provider filter.
 * @param entry - the route's directory entry.
 * @param query - filter text; blank matches every route.
 * @returns true when the id or display name contains the text, ignoring case.
 */
function matchesProviderQuery(entry: ProviderRow['entry'], query: string): boolean {
  const needle = query.trim().toLowerCase()
  return needle.length === 0 || entry.provider.toLowerCase().includes(needle)
    || entry.displayName.toLowerCase().includes(needle)
}

/** Values that vary around the shared provider-editor rendering. */
interface ProviderEditorRenderProps extends Pick<
  ProviderEditorProps,
  'namespace' | 'schema' | 'operations' | 't' | 'readOnly' | 'onClose' | 'hideTitle'
> {
  target: EditorTarget
  row: ProviderRow
}

/** The route facts an editor shows beside its fields. */
function routeFacts({ defaultBaseURL, baseURLEnv, nativeEnv, keyEnv, keyEnvUnchecked }: RouteFacts): RouteFacts {
  return {
    ...defaultBaseURL === undefined ? {} : { defaultBaseURL },
    ...baseURLEnv === undefined ? {} : { baseURLEnv },
    ...nativeEnv === undefined ? {} : { nativeEnv },
    ...keyEnv === undefined ? {} : { keyEnv },
    ...keyEnvUnchecked === undefined ? {} : { keyEnvUnchecked },
  }
}

/** Whether a settings layer holds no field: an absent layer, or one without a key. */
function emptyLayer(layer: unknown): boolean {
  return typeof layer !== 'object' || layer === null || Object.keys(layer).length === 0
}

/** Render an editor for either the setup posture or an expanded provider row. */
function renderProviderEditor({ target, row, ...props }: ProviderEditorRenderProps): ReactNode {
  return (
    <ProviderEditor
      // A route's settings address changes when a provider row starts or stops serving it; a draft and
      // revision read at one address must not be written to the other.
      key={[target.settingsNs, ...target.settingsPath].join('\n')}
      provider={target.provider}
      displayName={target.displayName}
      settingsPath={target.settingsPath}
      adapterNs={row.adapterNs}
      {...target.declared === true ? { declared: true } : {}}
      {...routeFacts(target)}
      {...props}
    />
  )
}

/**
 * The add card's catalog editor, whose close reports back to the draft it was opened for. A pi-ai route
 * opens on the keyed setup until the user chooses to add it without a key; any other route opens the editor.
 */
function DraftProviderEditor({
  draft, adapterNs, keyless, busy, schema, operations, t, readOnly, onKeyless, onClose, onBusyChange,
}: {
  readonly draft: CatalogDraft
  /** Namespace of the adapter serving the route. */
  readonly adapterNs: string
  /** Whether the user chose to add this route without the key check. */
  readonly keyless: boolean
  /** Whether the catalog panel has a write or an interrogation in flight. */
  readonly busy: boolean
  readonly schema: SettingsSchemaOperations
  readonly operations: ModelsOperations
  readonly t: (key: keyof typeof en) => string
  readonly readOnly: boolean
  /** Switch the draft named by this route to the keyless editor. */
  readonly onKeyless: (provider: string) => void
  readonly onClose: (changed: boolean, target: ProviderIdentity) => void
  readonly onBusyChange: (busy: boolean) => void
}) {
  const close = useCallback((changed: boolean): void => { onClose(changed, draft.target) }, [draft.target, onClose])
  const cancel = useCallback((): void => { onClose(false, draft.target) }, [draft.target, onClose])
  const done = useCallback((): void => { onClose(true, draft.target) }, [draft.target, onClose])
  if (draft.namespace.ns === PI_AI_ADAPTER_NS && !keyless) {
    return (
      <>
        <OnboardingProviderSetup
          provider={draft.target.provider}
          namespace={draft.namespace}
          settingsPath={draft.target.settingsPath}
          schema={schema}
          operations={operations}
          t={t}
          readOnly={readOnly}
          setDefault={false}
          submitLabelKey="addProviderStart"
          onCancel={cancel}
          onBusyChange={onBusyChange}
          onDone={done}
        />
        <button
          type="button"
          className={styles['secondaryButton']}
          disabled={readOnly || busy}
          onClick={() => { onKeyless(draft.target.provider) }}
        >
          {t('addWithoutKey')}
        </button>
      </>
    )
  }
  return (
    <ProviderEditor
      provider={draft.target.provider}
      displayName={draft.target.displayName}
      adapterNs={adapterNs}
      hideTitle
      {...routeFacts(draft.target)}
      namespace={draft.namespace}
      schema={schema}
      settingsPath={draft.target.settingsPath}
      operations={operations}
      t={t}
      readOnly={readOnly}
      onClose={close}
      onBusyChange={onBusyChange}
    />
  )
}

/**
 * Remove one user-added provider and its page-managed credential. Credential
 * removal comes first so a second-step failure leaves the provider row visible
 * and the whole operation safely retryable; both unsets are idempotent.
 * The settings removal names the profile rather than rebuilding its whole
 * namespace from a partial view.
 * @param operations - the page's Host operations.
 * @param controller - the page store to refresh.
 * @param target - the provider's settings address and optional managed credential.
 * @returns the failure message, or undefined once the write and reload landed.
 */
export async function removeProviderProfile(
  operations: ModelsOperations,
  controller: ModelsSettingsStore,
  target: { settingsNs: string; settingsPath: readonly string[]; credentialRef?: string },
): Promise<string | undefined> {
  if (target.credentialRef !== undefined) {
    const credential = await operations.removeCredential(target.credentialRef)
    if (credential !== undefined) return credential
  }
  const written = await operations.writeSettings(
    target.settingsNs,
    [{ op: 'unset', path: [...target.settingsPath] }],
    undefined,
  )
  if (written.kind !== 'written') return written.message
  await controller.load()
  return undefined
}

/**
 * Whether a provider configured in its adapter's whole section still needs its
 * first key: an unconfigured credential opens the setup card instead of
 * showing a row. A profile at a path inside a section, or a pi-ai provider
 * row, is one that somebody added, and waits for its key as an ordinary row.
 * This is the first-run posture alone — a user who can already reach some
 * provider gets an ordinary row with the missing-key dot, since nothing here
 * is blocking them.
 * @param row - the joined provider row.
 * @param anyUsable - whether any joined row can already serve requests.
 * @returns whether to render the setup card.
 */
export function needsSetup(row: ProviderRow, anyUsable: boolean): boolean {
  if (anyUsable) return false
  if (row.entry.settingsPath.length > 0 || row.adapterNs !== row.entry.settingsNs) return false
  return row.credential?.configured !== true
}

/**
 * The provider-card seat's credential fact: the reference this page would use
 * for the row — the profile's `apiKeyEnv`, or the page's derived
 * `<ROUTE>_API_KEY` while the profile names none — confirmed configured. The
 * derived half is what keeps the seat consistent with the editor on the
 * add-provider draft, whose dormant row names no reference yet. A resolving
 * native environment variable also counts while the profile names none.
 */
function keyConfiguredOf(row: ProviderRow): boolean {
  return row.apiKeyEnv !== undefined
    ? row.credential?.configured === true
    : row.derivedCredential?.configured === true || row.nativeEnv !== undefined
}

function targetOf(row: ProviderRow): EditorTarget {
  const managedRef = deriveKeyRef(row.entry.provider)
  const credentialRef = row.apiKeyEnv === managedRef
    && row.credential?.configured === true
    && row.credential.writable
    ? managedRef
    : undefined
  return {
    provider: row.entry.provider,
    displayName: row.entry.displayName,
    settingsNs: row.entry.settingsNs,
    settingsPath: row.entry.settingsPath,
    ...credentialRef === undefined ? {} : { credentialRef },
    // Only declared routes may expose route-owned fields.
    ...row.entry.declared === true ? { declared: true } : {},
    ...routeFacts({ ...row.entry, ...row }),
  }
}

/** Stable visible and accessible identity for one provider target. */
export function providerTargetLabel(target: ProviderIdentity): string {
  return target.provider === target.displayName
    ? target.provider
    : `${target.displayName} (${target.provider})`
}

/** Replace the one provider placeholder in localized destructive-action copy. */
export function providerCopy(template: string, target: ProviderIdentity): string {
  return template.replace('{provider}', () => providerTargetLabel(target))
}

/**
 * Render the Models section content column.
 * @param props - slot-delivered injected dependencies.
 * @returns the section, or null while the shell has not injected yet.
 */
export function ModelsSection(props: ModelsSectionProps): ReactNode {
  const { controller, useSnapshot, operations, schema, t, renderSlot } = props
  if (
    controller === undefined || useSnapshot === undefined || operations === undefined
    || schema === undefined || t === undefined
  ) return null
  return <Loaded injected={{ controller, useSnapshot, operations, schema, t }} renderSlot={renderSlot} />
}

function Loaded({ injected, renderSlot }: { injected: ModelsSectionFace; renderSlot: ModelsRenderSlot }): ReactNode {
  const { controller, operations, schema, t } = injected
  const auxiliary = useMemo(() => ({
    ...auxiliaryActions(controller, operations),
    reload: () => controller.reloadAuxiliary(),
  }), [controller, operations])
  const state = injected.useSnapshot(value => value)
  /** A new or failed surface waits for a current snapshot; background refreshes preserve its drafts. */
  const [hasReadySnapshot, setHasReadySnapshot] = useState(state.status === 'ready')
  if (state.status === 'ready' && !hasReadySnapshot) setHasReadySnapshot(true)
  if (state.status === 'error' && hasReadySnapshot) setHasReadySnapshot(false)
  const [editing, setEditing] = useState<EditorTarget | undefined>(undefined)
  const [addOpen, setAddOpen] = useState(false)
  const [addMode, setAddMode] = useState<AddMode>('catalog')
  /** The modes shown since the add card opened; each keeps its panel mounted. */
  const [visited, setVisited] = useState<ReadonlySet<AddMode>>(() => new Set())
  /** Whether each add panel has a write or an interrogation in flight. */
  const [catalogBusy, setCatalogBusy] = useState(false)
  const [customBusy, setCustomBusy] = useState(false)
  /** Filter typed into the add card's provider list, offered once the list is long. */
  const [providerQuery, setProviderQuery] = useState('')
  /** The catalog route whose add card skips the key check, for providers that authenticate some other way. */
  const [keylessProvider, setKeylessProvider] = useState<string | undefined>(undefined)
  /** Base of the add card's tab and panel ids. */
  const addId = useId()
  const [deleteTarget, setDeleteTarget] = useState<EditorTarget | undefined>(undefined)
  const [deleting, setDeleting] = useState(false)
  const [deleteFailure, setDeleteFailure] = useState<string | undefined>(undefined)
  const [savedTarget, setSavedTarget] = useState<ProviderIdentity | undefined>(undefined)
  // A local-server template the custom card opens prefilled with (Ollama, LM Studio, KoboldCpp).
  const [customTemplate, setCustomTemplate] = useState<ProviderTemplate | undefined>(undefined)
  const [dismissedSetup, setDismissedSetup] = useState<ReadonlySet<string>>(() => new Set())

  const announceSaved = useCallback((target: ProviderIdentity): void => {
    // Announced only once the refreshed directory is in the snapshot the
    // notice reads its name from: an apply can rename the route, and the
    // target captured when the card opened still carries the old name.
    void controller.load().then(() => { setSavedTarget(target) })
  }, [controller])

  /**
   * Close the add card whole. The catalog target is forgotten with it, since
   * `editing` doubles as the row editor's target once the card is closed and a
   * refresh could otherwise open the row of a provider the draft never saved.
   * The busy flags reset here because a panel that closes itself on success
   * unmounts before it can report idle.
   */
  const closeAdd = useCallback((): void => {
    setEditing(undefined)
    setAddOpen(false)
    setCatalogBusy(false)
    setCustomBusy(false)
    setCustomTemplate(undefined)
    setKeylessProvider(undefined)
    setProviderQuery('')
  }, [])

  const closeEditor = useCallback((changed: boolean, target: ProviderIdentity): void => {
    closeAdd()
    if (changed) announceSaved(target)
  }, [announceSaved, closeAdd])

  const closeCustomAdd = useCallback((changed: boolean): void => {
    closeAdd()
    if (changed) void controller.load()
  }, [closeAdd, controller])

  const changeAddMode = useCallback((next: AddMode): void => {
    setAddMode(next)
    setVisited(previous => new Set([...previous, next]))
  }, [])

  /**
   * Close a setup card, which owns none of the state above: the row-editor
   * and add cards each own one of those, so clearing them here would discard
   * a draft the user opened beside this card. Dismissal is this card's own —
   * the provider falls back to an ordinary row for the rest of the session,
   * and reopens through Edit.
   */
  const closeSetup = (changed: boolean, target: ProviderIdentity): void => {
    setDismissedSetup(previous => new Set([...previous, target.provider]))
    if (changed) announceSaved(target)
  }

  const closeDelete = useCallback((): void => {
    if (deleting) return
    setDeleteTarget(undefined)
    setDeleteFailure(undefined)
  }, [deleting])

  const confirmDelete = useCallback((): void => {
    /* v8 ignore next -- the action only renders with a target and is disabled while a deletion is pending */
    if (deleteTarget === undefined || deleting) return
    setDeleting(true)
    setDeleteFailure(undefined)
    void removeProviderProfile(operations, controller, deleteTarget)
      .then((failure) => {
        if (failure !== undefined) {
          setDeleteFailure(failure)
          return
        }
        setDeleteTarget(undefined)
      })
      .finally(() => { setDeleting(false) })
  }, [controller, deleteTarget, deleting, operations])

  // The saved provider as the directory currently names it. The route id is
  // what the apply cannot change, so it is what the notice is keyed by; a row
  // the same apply removed keeps the captured identity, since nothing newer
  // exists to name it with.
  const savedRow = savedTarget === undefined
    ? undefined
    : state.rows.find(row => row.entry.provider === savedTarget.provider)
  const savedIdentity = savedRow === undefined
    ? savedTarget
    : { provider: savedRow.entry.provider, displayName: savedRow.entry.displayName }

  // One fact decides both first-run postures on this page and the onboarding
  // step: whether the user already has a provider to talk to.
  const anyUsable = state.rows.some(providerUsable)
  const configured = state.rows.filter(row => row.configured)
  const configurable = state.rows.filter(row => state.namespaces.has(row.entry.settingsNs))
  const addable: AddableRow[] = state.rows.flatMap((row) => {
    const namespace = state.namespaces.get(row.entry.settingsNs)
    return namespace === undefined || row.configured ? [] : [{ row, namespace }]
  })
  // Hand-declared routes live in the pi-ai namespace, which is also the only
  // one whose schema names the protocols one may speak; without it mounted
  // there is nothing to declare and the mode is not offered.
  const piAi = state.namespaces.get(PI_AI_ADAPTER_NS)
  const protocols = protocolChoices(piAi, PI_AI_PROFILE_PATH, schema)
  const reasoningLevels = reasoningLevelChoices(piAi, PI_AI_PROFILE_PATH, schema)
  // Each mode is offered while its namespace is mounted and enabled while it
  // has something to offer; the card shows the chosen mode where both are
  // offered, else the only one there is. A mode's panel is mounted while it is
  // the shown mode or has been shown since the card opened — derived, so a
  // refresh that changes which modes are offered can never leave the card
  // without a panel.
  const catalogOffered = configurable.length > 0
  const catalogEnabled = addable.length > 0
  const customOffered = piAi !== undefined
  const customEnabled = protocols.length > 0
  const bothOffered = catalogOffered && customOffered
  const mode: AddMode = bothOffered ? addMode : customOffered ? 'custom' : 'catalog'
  const mounted = (candidate: AddMode): boolean => mode === candidate || visited.has(candidate)
  const switchLocked = catalogBusy || customBusy
  // The catalog draft: the row the user chose, kept through a refresh that
  // adopts or withdraws it elsewhere so a typed key is never discarded, for as
  // long as its namespace can still take the write; else the first row still
  // addable, since the mode can be entered by a refresh as well as by the
  // switch and the button only picks a target when it opens the card.
  const draft = ((): CatalogDraft | undefined => {
    if (!addOpen || !catalogOffered) return undefined
    const kept = editing === undefined ? undefined : state.namespaces.get(editing.settingsNs)
    if (editing !== undefined && kept !== undefined) return { target: editing, namespace: kept }
    const first = addable[0]
    return first === undefined ? undefined : { target: targetOf(first.row), namespace: first.namespace }
  })()
  // The draft's directory row, for the card extension seat. A refresh can drop
  // the row mid-draft (the route was adopted or withdrawn elsewhere); the
  // draft card stays while the seat simply has no row to dispatch.
  const addRow = draft === undefined
    ? undefined
    : state.rows.find(row => row.entry.provider === draft.target.provider)

  if (state.status === 'idle') void controller.load()
  if (state.status === 'error') {
    /* v8 ignore next -- an error status always carries text; the fallback satisfies the nullable type */
    const errorText = state.error ?? ''
    return (
      <div className={styles['section']}>
        <p className={styles['error']}>{`${t('loadFailed')}: ${errorText}`}</p>
        <button type="button" className={styles['secondaryButton']} onClick={() => { void controller.load() }}>
          {t('retry')}
        </button>
      </div>
    )
  }
  if (!hasReadySnapshot && state.status !== 'ready') {
    return (
      <div className={styles['section']}>
        <h2 className={styles['title']}>{t('title')}</h2>
        <p className={styles['intro']}>{t('intro')}</p>
      </div>
    )
  }

  return (
    <div className={styles['section']}>
      <div className={styles['sectionHeader']}>
        <h2 className={styles['title']}>{t('title')}</h2>
        <p className={styles['intro']}>{t('intro')}</p>
      </div>
      {!state.writable && state.status === 'ready' ? <p className={styles['notice']}>{t('readOnly')}</p> : null}
      {savedIdentity === undefined
        ? null
        : (
          <p className={styles['savedNotice']} role="status" aria-live="polite">
            {providerCopy(t('savedProvider'), savedIdentity)}
          </p>
        )}
      <ul className={styles['rows']}>
        {configured.map((row) => {
          const target = targetOf(row)
          const namespace = state.namespaces.get(target.settingsNs)
          /* v8 ignore next -- the join marks a row configured only when its namespace resolved */
          if (namespace === undefined) return null
          const error = row.entry.error === undefined
            ? null
            : (
              <div className={styles['failure']}>
                <p role="alert" className={styles['error']}>{row.entry.error}</p>
                <ModelsGuideLink t={t} />
              </div>
            )
          if (needsSetup(row, anyUsable) && !dismissedSetup.has(row.entry.provider)) {
            // First-run posture: the provider exists but has no key — the
            // setup card IS its presence on the page, until the user closes it.
            return (
              <li key={row.entry.provider} className={styles['setupCard']}>
                {error}
                {renderSlot(
                  'settings.models.provider-card',
                  { provider: row.entry, configured: row.configured, keyConfigured: keyConfiguredOf(row) },
                  { entryKey: row.adapterNs },
                )}
                {renderProviderEditor({
                  target,
                  row,
                  namespace,
                  schema,
                  operations,
                  t,
                  readOnly: !state.writable,
                  onClose: (changed) => { closeSetup(changed, target) },
                })}
              </li>
            )
          }
          const open = !addOpen && editing?.provider === row.entry.provider
          const credentialConfigured = row.credential?.configured === true
          const credentialMissing = !credentialConfigured
            && row.apiKeyEnv !== undefined
            && row.credential?.configured === false
          return (
            <li key={row.entry.provider} className={`${styles['rowCard']} ${open ? styles['rowCardOpen'] : ''}`}>
              <div className={styles['rowHead']}>
                <span className={styles['rowIdentity']}>
                  <span className={styles['rowName']}>{row.entry.displayName}</span>
                  {/* The open card edits this route, so it names the id its settings are stored under. */}
                  {open && row.entry.provider !== row.entry.displayName
                    ? <span className={styles['editorRoute']}>{row.entry.provider}</span>
                    : null}
                  {/* Only the adapter can tell a hand-declared route from a
                      shipped one it also has a stored profile for, so the tag
                      follows its answer and stays off when it gives none. */}
                  {row.entry.declared === true
                    ? <span className={styles['rowTag']}>{t('customTag')}</span>
                    : null}
                  {credentialConfigured
                    ? (
                      <span
                        className={`${styles['credentialDot']} ${styles['credentialDotConfigured']}`}
                        role="img"
                        aria-label={t('credentialConfigured')}
                        title={t('credentialConfigured')}
                      />
                    )
                    : credentialMissing
                      ? (
                        // A missing key is the one state the reader must act on, so it is worded.
                        <span className={styles['credentialMissing']}>
                          <span className={`${styles['credentialDot']} ${styles['credentialDotMissing']}`} aria-hidden="true" />
                          {t('credentialMissing')}
                        </span>
                      )
                      : null}
                </span>
                <span className={styles['rowActions']}>
                  {/* An open card is dismissed by its own Cancel. */}
                  {open
                    ? null
                    : (
                      <button
                        type="button"
                        className={styles['secondaryButton']}
                        aria-label={providerCopy(t('editProvider'), target)}
                        disabled={state.status !== 'ready'}
                        onClick={() => {
                          if (controller.store.getSnapshot().status !== 'ready') return
                          setSavedTarget(undefined)
                          // One card at a time: the add card closes with whatever
                          // it held, since closing either card would otherwise
                          // discard the other's draft.
                          setAddOpen(false)
                          setEditing(target)
                        }}
                      >
                        {t('edit')}
                      </button>
                    )}
                  {row.removable
                    ? (
                      <button
                        type="button"
                        className={styles['dangerButton']}
                        aria-label={providerCopy(t('removeProvider'), target)}
                        disabled={!state.writable || state.status !== 'ready'}
                        onClick={() => {
                          if (controller.store.getSnapshot().status !== 'ready') return
                          setSavedTarget(undefined)
                          setDeleteFailure(undefined)
                          setDeleteTarget(target)
                        }}
                      >
                        {t('remove')}
                      </button>
                    )
                    : null}
                </span>
              </div>
              {error}
              {renderSlot(
                'settings.models.provider-card',
                { provider: row.entry, configured: row.configured, keyConfigured: keyConfiguredOf(row) },
                { entryKey: row.adapterNs },
              )}
              {open
                ? renderProviderEditor({
                  target,
                  row,
                  // A provider row that the profile patch does not override runs with what its own layer
                  // gives it, so that is what a cleared field returns to; it differs from the composed base
                  // when a layer after the profile adds the row or sets its config.
                  namespace: row.adapterNs !== namespace.ns && emptyLayer(namespace.user)
                    ? { ...namespace, base: namespace.value }
                    : namespace,
                  schema,
                  operations,
                  t,
                  hideTitle: true,
                  readOnly: !state.writable,
                  onClose: (changed) => { closeEditor(changed, target) },
                })
                : null}
            </li>
          )
        })}
      </ul>
      <div className={styles['addBlock']}>
        {addOpen
          && (
            <div className={styles['addCard']}>
              <div className={styles['addModes']}>
                {bothOffered && (
                  <SegmentedControl
                    id={addId}
                    label={t('addMode')}
                    value={mode}
                    disabled={switchLocked}
                    options={[
                      {
                        value: 'catalog',
                        label: t('addCatalog'),
                        disabled: !catalogEnabled,
                        ...catalogEnabled ? {} : { title: t('addCatalogExhausted') },
                      },
                      {
                        value: 'custom',
                        label: t('addCustom'),
                        disabled: !customEnabled,
                        ...customEnabled ? {} : { title: t('addCustomUnavailable') },
                      },
                    ]}
                    onChange={changeAddMode}
                  />
                )}
                {!bothOffered && (
                  // One mode alone has no switch to name it, so the card
                  // carries the mode as its title instead.
                  <div className={styles['editorHeader']}>
                    <span className={styles['editorTitle']}>{t(mode === 'catalog' ? 'addCatalog' : 'addCustom')}</span>
                  </div>
                )}
                <p className={styles['advancedHint']}>
                  {t(mode === 'catalog' ? 'addCatalogHint' : 'addCustomHint')}
                </p>
              </div>
              {mounted('catalog') && draft !== undefined
                && (
                  <div
                    id={`${addId}-catalog-panel`}
                    {...bothOffered ? { role: 'tabpanel', 'aria-labelledby': `${addId}-catalog` } : {}}
                    hidden={mode !== 'catalog'}
                    className={styles['addPanel']}
                  >
                    <div className={styles['field']}>
                      <span className={styles['fieldLabel']}>{t('provider')}</span>
                      {addable.length > PROVIDER_SEARCH_FROM
                        ? (
                          <input
                            className={styles['input']}
                            type="search"
                            value={providerQuery}
                            placeholder={t('onboardingSearchProviders')}
                            aria-label={t('onboardingSearchProviders')}
                            disabled={catalogBusy}
                            onChange={(event) => { setProviderQuery(event.target.value) }}
                          />
                        )
                        : null}
                      <select
                        className={`${styles['input']} ${styles['selectInput']}`}
                        value={draft.target.provider}
                        aria-label={t('provider')}
                        disabled={catalogBusy}
                        onChange={(event) => {
                          const picked = addable.find(candidate => candidate.row.entry.provider === event.target.value)
                          /* v8 ignore next -- the select only lists addable rows */
                          if (picked === undefined) return
                          setEditing(targetOf(picked.row))
                        }}
                      >
                        {addable
                          .filter(({ row }) => row.entry.provider === draft.target.provider
                            || matchesProviderQuery(row.entry, providerQuery))
                          .map(({ row }) => (
                            <option key={row.entry.provider} value={row.entry.provider}>
                              {providerDisplayName(row.entry.provider, row.entry.displayName)}
                            </option>
                          ))}
                      </select>
                    </div>
                    {addRow === undefined
                      ? null
                      : renderSlot(
                        'settings.models.provider-card',
                        { provider: addRow.entry, configured: addRow.configured, keyConfigured: keyConfiguredOf(addRow) },
                        { entryKey: addRow.adapterNs },
                      )}
                    <DraftProviderEditor
                      key={draft.target.provider}
                      draft={draft}
                      adapterNs={addRow?.adapterNs ?? draft.namespace.ns}
                      keyless={keylessProvider === draft.target.provider}
                      busy={catalogBusy}
                      schema={schema}
                      operations={operations}
                      t={t}
                      readOnly={!state.writable}
                      onKeyless={setKeylessProvider}
                      onClose={closeEditor}
                      onBusyChange={setCatalogBusy}
                    />
                  </div>
                )}
              {mounted('custom') && piAi !== undefined
                && (
                  <div
                    id={`${addId}-custom-panel`}
                    {...bothOffered ? { role: 'tabpanel', 'aria-labelledby': `${addId}-custom` } : {}}
                    hidden={mode !== 'custom'}
                    className={styles['addPanel']}
                  >
                    <CustomProviderCard
                      key={customTemplate?.id ?? 'blank'}
                      taken={state.rows.map(row => row.entry.provider)}
                      protocols={protocols}
                      reasoningLevels={reasoningLevels}
                      revision={piAi.revision}
                      operations={operations}
                      t={t}
                      readOnly={!state.writable}
                      initial={customTemplate}
                      onClose={closeCustomAdd}
                      onBusyChange={setCustomBusy}
                    />
                  </div>
                )}
            </div>
          )}
        {!addOpen && (catalogOffered || customOffered) && (
          // One entry for both ways to gain a provider; the card behind it
          // splits them. Full width, so it lines up with the rows above.
          <div className={styles['addActions']}>
            <button
              type="button"
              className={styles['addButton']}
              disabled={!state.writable || state.status !== 'ready' || (!catalogEnabled && !customEnabled)}
              onClick={() => {
                if (controller.store.getSnapshot().status !== 'ready') return
                const first = addable[0]
                const initial: AddMode = catalogEnabled ? 'catalog' : 'custom'
                setSavedTarget(undefined)
                setEditing(first === undefined ? undefined : targetOf(first.row))
                setAddMode(initial)
                setVisited(new Set([initial]))
                setAddOpen(true)
              }}
            >
              <IconPlusOutlineRegular size={14} />
              {t('add')}
            </button>
            {customOffered && customEnabled && LOCAL_PROVIDER_TEMPLATES.map(template => (
              <button
                key={template.id}
                type="button"
                className={styles['addButton']}
                disabled={!state.writable}
                onClick={() => {
                  setSavedTarget(undefined)
                  setEditing(undefined)
                  setCustomTemplate(template)
                  setAddMode('custom')
                  setVisited(new Set<AddMode>(['custom']))
                  setAddOpen(true)
                }}
              >
                <IconPlusOutlineRegular size={14} />
                {template.displayName}
              </button>
            ))}
          </div>
        )}
      </div>
      {state.auxiliary !== undefined && (
        <AuxiliaryModels {...auxiliary} data={state.auxiliary} readOnly={!state.writable} loading={state.status !== 'ready'} t={t} />
      )}
      {renderSlot('settings.models.footer', {})}
      <Modal
        open={deleteTarget !== undefined}
        onClose={closeDelete}
        title={deleteTarget === undefined ? '' : providerCopy(t('deleteTitle'), deleteTarget)}
        closeLabel={t('close')}
        description={deleteTarget === undefined
          ? ''
          : providerCopy(
            deleteTarget.credentialRef === undefined
              ? t('deleteDescription')
              : t('deleteDescriptionWithCredential'),
            deleteTarget,
          )}
        className={styles['deleteDialog'] as string}
        footer={(
          <>
            <Button variant="outline" data-modal-autofocus disabled={deleting} onClick={closeDelete}>
              {t('cancel')}
            </Button>
            <Button
              variant="outline"
              className={styles['deleteConfirm']}
              disabled={deleting}
              onClick={confirmDelete}
            >
              {deleteTarget === undefined
                ? ''
                : providerCopy(deleting ? t('deleting') : t('deleteConfirm'), deleteTarget)}
            </Button>
          </>
        )}
      >
        {deleteFailure === undefined ? null : <p className={styles['error']}>{deleteFailure}</p>}
      </Modal>
    </div>
  )
}
