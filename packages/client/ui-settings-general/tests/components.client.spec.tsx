// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { allowAllAccess, bindSnapshotSelector, RemoteError } from '@deepseek-ai/dsh-client-test-runtime'
import type { GeneralSectionComponentProps } from '../src/client/GeneralSection.tsx'
import { GeneralSection } from '../src/client/GeneralSection.tsx'
import { SettingsPageContext } from '../src/client/settings-parts.tsx'
import {
  GeneralGroup, DisplayGroup, InteractionGroup, NotificationsGroup, DataGroup, UpdatesGroup,
} from '../src/client/GeneralGroup.tsx'
import { CloseLabel, HeaderContent, TriggerContent } from '../src/client/chrome.tsx'
import type { TriggerContentProps } from '../src/client/chrome.tsx'
import { SettingsDocumentAction } from '../src/client/SettingsDocumentAction.tsx'
import { DeveloperToolsRow } from '../src/client/DeveloperToolsRow.tsx'
import { DesktopAttentionRow } from '../src/client/DesktopAttentionRow.tsx'
import type { DesktopAttentionSettings } from '../src/types.ts'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { SettingsDescribeMirror } from '@deepseek-ai/dsh-client-ui-settings/src/client/settings-mirror.ts'
import { SettingsDocumentStore } from '../src/client/settings-document-store.ts'

// Every fixture carries the resource hook the resources plugin merges into GlobalStandardProps.
const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })

/** Store over a real mirror derived from the same scripted context. */
function derivedDocumentStore(remote: object) {
  const ctx = { remote } as never
  return new SettingsDocumentStore(ctx, new SettingsDescribeMirror(ctx))
}
import { en, es } from '../src/client/locales.ts'
import { CurrentVersionRow } from '../src/client/CurrentVersionRow.tsx'
import { DesktopUpdateBadge } from '../src/client/DesktopUpdateIndicator.tsx'
import { HostReleasePrompt, type HostReleasePromptProps } from '../src/client/HostReleasePrompt.tsx'
import type { DesktopUpdateView } from '../src/types.ts'

afterEach(() => { cleanup(); vi.unstubAllEnvs() })

// The seat's key domain is settings ∪ common; the stub answers from the
// package dictionary and falls back to the key like the real chain.
const t: TriggerContentProps['t'] = key => (en as Record<string, string>)[key] ?? key

// Global standard kit stubs: none of these components consume the hooks.
const unusedHook = (() => { throw new Error('unused by settings-general components') }) as never
type AttentionSnapshot = Parameters<Parameters<TriggerContentProps['useSessionStatus']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionStatus: TriggerContentProps['useSessionStatus'] = selector => selector(noAttention)
const kit = {
  useSessions: unusedHook, useSessionStatus,
  usePanelInfo, useSessionRetainInfo: () => undefined, useResource, useWorkspaces: unusedHook,
  ...allowAllAccess,
  useContextMenu: contextMenuHook(),
  ...responsiveHooks(), ...themeHooks(),
}

describe('Desktop collapsed update badge', () => {
  it('shows update and retry status and yields to connection feedback', () => {
    let state: DesktopUpdateView = { failed: false, opening: false }
    let connection: 'connected' | 'connecting' | 'disconnected' = 'connected'
    const props = { ...kit, t,
      useDesktopUpdate: (select => select(state)) as Parameters<typeof DesktopUpdateBadge>[0]['useDesktopUpdate'],
      useConnectionState: (select => select(connection)) as Parameters<typeof DesktopUpdateBadge>[0]['useConnectionState'],
    }
    const view = render(<DesktopUpdateBadge {...props} />)
    expect(screen.queryByRole('img')).toBeNull()
    state = { ...state, presentation: { phase: 'available', version: '1.0.1' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: 'Update' })).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    state = { ...state, failed: true }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.retry'] })).toBeTruthy()
    state = { failed: true, opening: false }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.retry'] })).toBeTruthy()
    state = { failed: false, opening: false, presentation: { phase: 'error', failure: 'install' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.getByRole('img', { name: en['desktop.update.retry'] })).toBeTruthy()
    state = { ...state, presentation: { phase: 'idle' } }
    view.rerender(<DesktopUpdateBadge {...props} />)
    expect(screen.queryByRole('img')).toBeNull()
    for (const value of ['connecting', 'disconnected'] as const) {
      connection = value
      view.rerender(<DesktopUpdateBadge {...props} />)
      expect(screen.queryByRole('img')).toBeNull()
    }
  })
})

it('toggles developer tools using the accepted setting and disables duplicate writes', async () => {
  const state = createSnapshotStore(false)
  let finish!: () => void
  const setEnabled = vi.fn((enabled: boolean) => new Promise<void>((resolve) => {
    finish = () => { state.set(enabled); resolve() }
  }))
  render(<DeveloperToolsRow {...kit} t={t} useDeveloperTools={bindSnapshotSelector(state)} setEnabled={setEnabled} />)
  const toggle = screen.getByRole('switch', { name: 'Show coding view' })
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  expect(setEnabled).toHaveBeenCalledWith(true)
  expect(toggle.hasAttribute('disabled')).toBe(true)
  finish()
  await waitFor(() => { expect(toggle.getAttribute('aria-checked')).toBe('true') })
  expect(toggle.hasAttribute('disabled')).toBe(false)
})

describe('chrome content', () => {
  it('TriggerContent renders the icon with the label in the wide column', () => {
    const { container } = render(<TriggerContent {...kit} wide t={t} />)
    expect(container.querySelector('svg')).toBeTruthy()
    expect(screen.getByText('Settings')).toBeTruthy()
  })

  it('TriggerContent drops the label in the rail state', () => {
    const { container } = render(<TriggerContent {...kit} wide={false} t={t} />)
    expect(container.querySelector('svg')).toBeTruthy()
    expect(screen.queryByText('Settings')).toBeNull()
  })

  it('HeaderContent and CloseLabel render their translated text', () => {
    render(<HeaderContent {...kit} t={t} />)
    render(<CloseLabel {...kit} t={t} />)
    expect(screen.getByText('Settings')).toBeTruthy()
    expect(screen.getByText('Close')).toBeTruthy()
  })
})

describe('General group bodies', () => {
  it.each([
    [GeneralGroup, 'settings.general.item'],
    [DisplayGroup, 'settings.general.group.display.item'],
    [InteractionGroup, 'settings.general.group.interaction.item'],
    [NotificationsGroup, 'settings.general.group.notifications.item'],
    [DataGroup, 'settings.general.group.data.item'],
    [UpdatesGroup, 'settings.general.group.updates.item'],
  ] as const)('renders the declared child slot for %s', (Group, slotName) => {
    const renderSlot = vi.fn(() => 'Preference content')
    const view = render(<Group {...kit} renderSlot={renderSlot} />)
    expect(view.container.textContent).toBe('Preference content')
    expect(renderSlot).toHaveBeenCalledExactlyOnceWith(slotName, {}, undefined)
  })
})

describe('GeneralSection', () => {
  function mount(groups: readonly { id: string; label: string }[]) {
    const source = createSnapshotStore(groups)
    const renderSlot = vi.fn(
      ((key: string, _owner: object, options?: { only?: string }) => <div data-testid={`slot-${key}-${options?.only}`} />) as GeneralSectionComponentProps['renderSlot'],
    )
    const props: GeneralSectionComponentProps = {
      ...kit, t, renderSlot, close: vi.fn(), useGroups: bindSnapshotSelector(source),
      useItems: select => select(new Map()),
    }
    const view = render(<GeneralSection {...props} />)
    return { view, renderSlot, source }
  }

  it('renders supplied group labels and each group slot in ledger order', () => {
    const { renderSlot } = mount([
      { id: 'custom', label: 'Custom preferences' },
      { id: 'display', label: 'Chat experience' },
    ])
    expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent))
      .toEqual(['Custom preferences', 'Chat experience'])
    expect(renderSlot).toHaveBeenNthCalledWith(1, 'settings.general.group', {}, { only: 'custom' })
    expect(renderSlot).toHaveBeenNthCalledWith(2, 'settings.general.group', {}, { only: 'display' })
    expect(screen.getByTestId('slot-settings.general.group-custom')).toBeTruthy()
  })

  it('names a page with one subject in its title alone', () => {
    const props: GeneralSectionComponentProps = {
      ...kit, t, renderSlot: () => null, close: vi.fn(), useGroups: select => select([]),
      useItems: select => select(new Map([['notifications', { label: 'Notifications', items: [{ id: 'desktop-attention', label: undefined }] }]])),
    }
    render(<SettingsPageContext value="general.notifications"><GeneralSection {...props} /></SettingsPageContext>)
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Notifications')
    expect(screen.getByRole('heading', { level: 3 }).className).toContain('hiddenTitle')
  })

  it('follows group additions, localized labels, and removal through its injected source', () => {
    const { source } = mount([{ id: 'custom', label: 'Custom preferences' }])
    act(() => {
      source.set([
        { id: 'display', label: '会话偏好' },
        { id: 'custom', label: '扩展偏好' },
      ])
    })
    expect(screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent))
      .toEqual(['会话偏好', '扩展偏好'])
    act(() => { source.set([{ id: 'display', label: '会话偏好' }]) })
    expect(screen.queryByText('扩展偏好')).toBeNull()
    expect(screen.getByTestId('slot-settings.general.group-display')).toBeTruthy()
  })

  it('keeps a group accessible when its registered id contains whitespace', () => {
    const { renderSlot } = mount([{ id: 'plugin preferences', label: 'Plugin preferences' }])
    expect(screen.getByRole('region', { name: 'Plugin preferences' })).toBeTruthy()
    expect(renderSlot).toHaveBeenCalledWith('settings.general.group', {}, { only: 'plugin preferences' })
  })

  it('renders the page title without group headings when the ledger is empty', () => {
    const { renderSlot } = mount([])
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('General')
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
    expect(renderSlot).not.toHaveBeenCalled()
  })

  it('declares registration dividers without styling internal roots', () => {
    const css = readFileSync(
      resolve(import.meta.dirname, '../src/client/GeneralSection.module.css'), 'utf8',
    )
    expect(css).toContain(".card > [data-slot='settings.general.group'] > [data-slot-item] > [data-slot] > [data-slot-item] > :last-child,")
    expect(css).toContain('[data-slot-item]:where(:not(:has(~ [data-slot-error], ~ [data-slot-item] > *))) > :last-child,')
    expect(css).not.toContain(".section > [data-slot='settings.general.item']")
    expect(css).not.toContain(':global(')
  })
})

describe('SettingsDocumentAction', () => {
  it('appears only for a file-backed provider and requests its Host-owned document', async () => {
    const openDocument = vi.fn(() => Promise.resolve({
      ok: true as const, value: { opened: true as const },
    }))
    const controller = derivedDocumentStore({
      settings: {
        describe: vi.fn(() => Promise.resolve({
          ok: true as const,
          value: { writable: true, hasDocument: true, namespaces: [] },
        })),
        openSettingsDocument: openDocument,
      },
    })
    render(<SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    />)
    const action = await screen.findByRole('button', { name: 'Open configuration file' })
    fireEvent.click(action)
    await waitFor(() => { expect(openDocument).toHaveBeenCalledWith() })
  })

  it('stays absent without a document and follows a mirror refresh to available', async () => {
    const describe = vi.fn()
      .mockResolvedValueOnce({ ok: true as const, value: { writable: true, hasDocument: false, namespaces: [] } })
      .mockResolvedValueOnce({ ok: true as const, value: { writable: true, hasDocument: true, namespaces: [] } })
    const ctx = { remote: { settings: { describe, openSettingsDocument: vi.fn() } } } as never
    const mirror = new SettingsDescribeMirror(ctx)
    const controller = new SettingsDocumentStore(ctx, mirror)
    const first = render(<SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    />)
    await waitFor(() => { expect(controller.store.getSnapshot().status).toBe('unavailable') })
    expect(screen.queryByRole('button', { name: 'Open configuration file' })).toBeNull()
    first.unmount()
    render(<SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    />)
    // A remount alone re-reads nothing; availability moves with the mirror's
    // own refresh (a document commit or reconnect in production).
    await waitFor(() => { expect(controller.store.getSnapshot().status).toBe('unavailable') })
    expect(describe).toHaveBeenCalledTimes(1)
    await mirror.load()
    expect(await screen.findByRole('button', { name: 'Open configuration file' })).toBeTruthy()
    expect(describe).toHaveBeenCalledTimes(2)
  })

  it('keeps the action available and reports a native-open failure', async () => {
    const controller = derivedDocumentStore({
      settings: {
        describe: vi.fn(() => Promise.resolve({
          ok: true as const,
          value: { writable: true, hasDocument: true, namespaces: [] },
        })),
        openSettingsDocument: vi.fn(() => Promise.resolve({
          ok: false as const,
          error: new RemoteError('gateway/internal', 'xdg-open missing', {}),
        })),
      },
    })
    render(<SettingsDocumentAction
      {...kit}
      t={t}
      controller={controller}
      useSnapshot={bindSnapshotSelector(controller.store)}
    />)
    fireEvent.click(await screen.findByRole('button', { name: 'Open configuration file' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Could not open configuration file')
    expect(screen.getByRole('button', { name: 'Open configuration file' })).toBeTruthy()
  })
})

it('reports a failed developer-tool write and allows retry', async () => {
  const state = createSnapshotStore(false)
  const setEnabled = vi.fn().mockRejectedValueOnce(new Error('offline')).mockImplementation(async (enabled: boolean) => { state.set(enabled) })
  render(<DeveloperToolsRow {...kit} t={t} useDeveloperTools={bindSnapshotSelector(state)} setEnabled={setEnabled} />)
  const toggle = screen.getByRole('switch', { name: 'Show coding view' })
  fireEvent.click(toggle)
  expect((await screen.findByRole('alert')).textContent).toBe('Could not save. Please try again.')
  expect(toggle.hasAttribute('disabled')).toBe(false)
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  fireEvent.click(toggle)
  await waitFor(() => { expect(toggle.getAttribute('aria-checked')).toBe('true') })
  expect(screen.queryByRole('alert')).toBeNull()
})

describe('current version', () => {
  it.each([
    ['Current version: 1.2.3-rc.4', en],
    ['Versión actual: 1.2.3-rc.4', es],
  ])('renders the localized release label %s', (expected, dictionary) => {
    vi.stubEnv('DSH_CLIENT_VERSION', '1.2.3-rc.4')
    const translate: TriggerContentProps['t'] = (key, params) => {
      let text = (dictionary as Record<string, string>)[key] ?? key
      for (const [name, value] of Object.entries(params ?? {})) text = text.replace(`{${name}}`, String(value))
      return text
    }
    render(<CurrentVersionRow {...kit} t={translate} />)
    expect(screen.getByText(expected)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('omits the row when a partial build has no version metadata', () => {
    vi.stubEnv('DSH_CLIENT_VERSION', undefined)
    const view = render(<CurrentVersionRow {...kit} t={t} />)
    expect(view.container.textContent).toBe('')
  })
})

describe('Desktop attention row', () => {
  const initial: DesktopAttentionSettings = { notifications: true, notifyWhenFocused: false, keepAwake: true }

  it('renders nothing before the preferences load', () => {
    const state = createSnapshotStore<DesktopAttentionSettings | undefined>(undefined)
    const { container } = render(<DesktopAttentionRow {...kit} t={t} useAttention={bindSnapshotSelector(state)} shown={['keepAwake']} update={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })

  it('toggles each preference and reports a failed save', async () => {
    const state = createSnapshotStore<DesktopAttentionSettings | undefined>(initial)
    const update = vi.fn(() => Promise.reject(new Error('write failed')))
    render(<DesktopAttentionRow {...kit} t={t} useAttention={bindSnapshotSelector(state)} shown={['notifyWhenFocused', 'keepAwake']} update={update} />)
    // The registration that shows two preferences leaves the third to another page.
    expect(screen.queryByRole('switch', { name: en['attention.notifications.title'] })).toBeNull()
    fireEvent.click(screen.getByRole('switch', { name: en['attention.keepAwake.title'] }))
    await waitFor(() => { expect(screen.getByRole('alert').textContent).toBe(en['attention.error']) })
    expect(update).toHaveBeenCalledWith({ keepAwake: false })
    await waitFor(() => { expect(screen.getByRole('switch', { name: en['attention.focused.title'] }).hasAttribute('disabled')).toBe(false) })
    fireEvent.click(screen.getByRole('switch', { name: en['attention.focused.title'] }))
    expect(update).toHaveBeenLastCalledWith({ notifyWhenFocused: true })
  })
})

describe('Host release change confirmation', () => {
  type Release = { version: string; commit?: string }
  type Change = { page: Release | undefined; previous: Release | undefined; host: Release | undefined } | undefined
  function prompt(change: Change, dictionary: Record<string, string> = en) {
    const dismissRelease = vi.fn()
    const reloadPage = vi.fn()
    const props: HostReleasePromptProps = {
      ...kit,
      t: key => dictionary[key] ?? key,
      useReleaseChange: select => select(change),
      dismissRelease,
      reloadPage,
    }
    return { dismissRelease, reloadPage, view: render(<HostReleasePrompt {...props} />) }
  }

  it('stays hidden while no release change is announced', () => {
    prompt(undefined)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('shows the service and page transitions and either reloads or keeps the page', () => {
    const { dismissRelease, reloadPage } = prompt({
      page: { version: '0.2.1' }, previous: { version: '0.2.2' }, host: { version: '0.2.3', commit: 'abc1234' },
    })
    const dialog = screen.getByRole('dialog', { name: 'Service version changed' })
    // Changed versions show only the versions.
    expect(dialog.textContent).toContain('Service0.2.20.2.3Page0.2.10.2.3')
    expect(dialog.textContent).toContain(en['hostRelease.description'])
    // The dialog opens without a user gesture; initial focus keeps the page.
    expect(document.activeElement?.textContent).toBe('Not now')
    fireEvent.click(screen.getByRole('button', { name: 'Reload to load the new version' }))
    expect(reloadPage).toHaveBeenCalledOnce()
    expect(dismissRelease).not.toHaveBeenCalled()
    const keep = screen.getAllByRole('button', { name: 'Not now' })
    // The footer action and the dialog's close control both keep the page.
    expect(keep).toHaveLength(2)
    for (const button of keep) fireEvent.click(button)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(dismissRelease).toHaveBeenCalledTimes(3)
  })

  it('shows commits for a transition within one version and labels what the Host did not publish', () => {
    prompt({
      page: { version: '0.2.0' },
      previous: { version: '0.2.1', commit: 'aaaaaaa' },
      host: { version: '0.2.1', commit: 'bbbbbbb' },
    })
    expect(screen.getByRole('dialog').textContent).toContain('Serviceaaaaaaabbbbbbb' + 'Page0.2.00.2.1')
    cleanup()
    prompt({ page: { version: '0.2.1' }, previous: { version: '0.2.1' }, host: { version: '0.2.1', commit: 'bbbbbbb' } }, es)
    expect(screen.getByRole('dialog', { name: es['hostRelease.title'] }).textContent)
      .toContain('ServicioDesconocidabbbbbbbPáginaDesconocidabbbbbbb')
    cleanup()
    prompt({ page: undefined, previous: undefined, host: { version: '0.2.1' } })
    expect(screen.getByRole('dialog').textContent).toContain('ServiceUnknown0.2.1PageUnknown0.2.1')
    cleanup()
    prompt({ page: { version: '0.2.1' }, previous: { version: '0.2.1' }, host: undefined })
    expect(screen.getByRole('dialog').textContent).toContain('Service0.2.1UnknownPage0.2.1Unknown')
  })
})
