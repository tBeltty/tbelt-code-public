// @vitest-environment jsdom
import { contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Menu, Modal, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { allowAllAccess, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { ReactNode } from 'react'
import { useState } from 'react'
import type {
  SidebarFooterActionOwnerProps, SidebarPanelMetadata, SidebarRootComponentProps, SidebarSectionHookContext, SidebarSectionOwnerProps,
  SidebarSessionActionOwnerProps,
  SidebarSettingsOwnerProps,
} from '../src/client/contract/slots.ts'
import { FrameControls, FrameLeading, type FrameControlsProps } from '../src/client/FrameControls.tsx'
import { SidebarRoot } from '../src/client/SidebarRoot.tsx'
import { en } from '../src/client/locales.ts'
import { en as commonEn } from '@deepseek-ai/dsh-client-locale/src/locales/en.ts'

// Every fixture carries the resource hook the resources plugin merges into GlobalStandardProps.
const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })

const t: SidebarRootComponentProps['t'] = makeTranslate({ ...commonEn, ...en })

afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.platform
  vi.useRealTimers()
})

// The shell never reads the global hooks itself, but they ride the standard
// props share; stub them as never-called functions.
const neverHook = (() => { throw new Error('shell must not read global hooks') }) as never
type AttentionSnapshot = Parameters<Parameters<SidebarRootComponentProps['useSessionStatus']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionStatus: SidebarRootComponentProps['useSessionStatus'] = selector => selector(noAttention)

/** Strip controls beside a closed sidebar, with every service answering its default. */
function makeControls(): FrameControlsProps {
  return {
    collapsed: true, ...allowAllAccess, useShortcuts: selector => selector([]),
    toggleSidebar: vi.fn(), startSession: vi.fn(), requestSearch: vi.fn(), trackEntryClick: vi.fn(), t,
  }
}

function mountShell({ collapsed = false, width = 300, drawer = false, shortcuts = [], panels = [], content }: {
  collapsed?: boolean
  width?: number
  drawer?: boolean
  shortcuts?: readonly ShortcutCatalogEntry[]
  panels?: readonly SidebarPanelMetadata[]
  content?: ReactNode
} = {}) {
  const startSession = vi.fn()
  const toggleSidebar = vi.fn()
  const requestSearch = vi.fn()
  const trackEntryClick = vi.fn<SidebarRootComponentProps['trackEntryClick']>()
  let regionOwner: SidebarSectionOwnerProps | undefined
  let regionContext: SidebarSectionHookContext | undefined
  let settingsOwner: SidebarSettingsOwnerProps | undefined
  let footerActionOwner: SidebarFooterActionOwnerProps | undefined
  let sessionActionOwner: SidebarSessionActionOwnerProps | undefined
  let sessionActionChildren: ReactNode
  const brandMark = <span data-testid="custom-brand-mark">M</span>
  const brandName = <span data-testid="custom-brand-name">Custom Brand</span>
  let current = { collapsed, width, drawer, animating: false }
  const root = () => (
    <SidebarRoot
      drawer={current.drawer} animating={current.animating}
      collapsed={current.collapsed} width={current.width}
      useSessions={neverHook} useSessionStatus={useSessionStatus} useSessionRetainInfo={neverHook}
      usePanelInfo={usePanelInfo} selectPanel={() => {}} usePanels={selector => selector(panels)} useEntryPins={selector => selector([])}
      useEntryActions={selector => selector(false)} setPinned={vi.fn()}
      useShortcuts={selector => selector(shortcuts)}
      useContextMenu={contextMenuHook()} {...responsiveHooks()} {...themeHooks()} useResource={useResource} useWorkspaces={neverHook}
      {...allowAllAccess}
      startSession={startSession} toggleSidebar={toggleSidebar} requestSearch={requestSearch} trackEntryClick={trackEntryClick} t={t}
      renderFactorySlot={() => null}
      renderSlot={((
        key: string,
        owner: SidebarFooterActionOwnerProps | SidebarSectionOwnerProps | SidebarSessionActionOwnerProps | SidebarSettingsOwnerProps,
        opts?: { hookContext?: SidebarSectionHookContext; children?: ReactNode },
      ) => {
        if (key === 'sidebar.brand.mark') return brandMark
        if (key === 'sidebar.brand.name') return brandName
        if (key === 'sidebar.panellist') return <span aria-hidden="true">P</span>
        if (key === 'sidebar.settings') {
          settingsOwner = owner
          return <div data-testid="settings-seat" data-wide={owner.wide} />
        }
        if (key === 'sidebar.footer.action') {
          footerActionOwner = owner
          return <div data-testid="footer-action-seat" data-wide={owner.wide} />
        }
        if (key === 'sidebar.session.action') {
          sessionActionOwner = owner
          sessionActionChildren = opts?.children
          return <>{opts?.children}<div data-testid="session-action-seat" data-wide={owner.wide} /></>
        }
        regionOwner = owner as SidebarSectionOwnerProps
        regionContext = opts?.hookContext
        return <div data-testid="region" data-wide={owner.wide}>{content}</div>
      }) as SidebarRootComponentProps['renderSlot']}
    />
  )
  const view = render(root())
  return {
    startSession,
    toggleSidebar,
    requestSearch,
    trackEntryClick,
    regionOwner: () => {
      if (regionOwner === undefined) throw new Error('region owner not rendered')
      return regionOwner
    },
    regionContext: () => {
      if (regionContext === undefined) throw new Error('region hookContext not rendered')
      return regionContext
    },
    settingsOwner: () => {
      if (settingsOwner === undefined) throw new Error('settings owner not rendered')
      return settingsOwner
    },
    footerActionOwner: () => {
      if (footerActionOwner === undefined) throw new Error('footer action owner not rendered')
      return footerActionOwner
    },
    sessionActionOwner: () => {
      if (sessionActionOwner === undefined) throw new Error('session action owner not rendered')
      return sessionActionOwner
    },
    sessionActionChildren: () => sessionActionChildren,
    rerender(next: Partial<typeof current>) {
      current = { ...current, ...next }
      view.rerender(root())
    },
  }
}

describe('SidebarRoot shell', () => {
  it('puts navigation and workspaces in one viewport without scrolling primary controls or the footer', () => {
    mountShell({ panels: [{ id: 'notes' as SidebarPanelMetadata['id'], order: 1, label: 'Notes' }] })
    const viewport = document.querySelector('[data-sidebar-scrollport]')!
    expect(viewport.contains(screen.getByRole('navigation'))).toBe(true)
    expect(viewport.contains(screen.getByTestId('region'))).toBe(true)
    expect(viewport.contains(screen.getByRole('button', { name: 'New session' }))).toBe(false)
    expect(viewport.contains(screen.getByTestId('settings-seat'))).toBe(false)
    expect(viewport.contains(screen.getByTestId('footer-action-seat'))).toBe(false)
  })

  it('marks its column while the frame reports that its tracks ease', () => {
    const shell = mountShell()
    expect(document.querySelector('[data-sidebar-animating]')).toBeNull()
    shell.rerender({ animating: true })
    const marked = document.querySelector('[data-sidebar-animating]')
    expect(marked?.contains(document.querySelector('[data-sidebar-scrollport]'))).toBe(true)
    expect(marked?.parentElement?.closest('[data-sidebar-animating]')).toBeNull()
    shell.rerender({ animating: false })
    expect(document.querySelector('[data-sidebar-animating]')).toBeNull()
  })

  it('hands the section a stable scroller hook bound to this sidebar viewport', () => {
    const shell = mountShell()
    const scroller = shell.regionContext().useSectionScroller()
    shell.rerender({ width: 320 })
    expect(shell.regionContext().useSectionScroller()).toBe(scroller)
    const viewport = document.querySelector<HTMLDivElement>('[data-sidebar-scrollport]')!
    const unbound = new WheelEvent('wheel', { deltaY: 40, cancelable: true })
    viewport.dispatchEvent(unbound)
    expect(unbound.defaultPrevented).toBe(false)
    scroller.bindScrollerRef(document.createElement('div'))
    const bound = new WheelEvent('wheel', { deltaY: 40, cancelable: true })
    viewport.dispatchEvent(bound)
    expect(bound.defaultPrevented).toBe(true)
  })

  it('advertises the effective new-session binding', () => {
    const shortcut: ShortcutCatalogEntry = { id: 'session.new' as ShortcutCommandId, label: 'New', aliases: [],
      binding: null, modified: true, conflicts: [], issue: null, keys: ['Ctrl', 'N'], aria: 'Control+N' }
    mountShell({ shortcuts: [shortcut] })
    const expanded = screen.getByRole('button', { name: 'New session' })
    expect(expanded.getAttribute('aria-keyshortcuts')).toBe('Control+N')
    fireEvent.pointerEnter(expanded)
    fireEvent.focus(expanded)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(Array.from(expanded.querySelectorAll('kbd'), key => key.textContent)).toEqual(['Ctrl', 'N'])
    cleanup()
    render(<FrameControls {...makeControls()} useShortcuts={select => select([shortcut])} />)
    const button = screen.getByRole('button', { name: 'New session' })
    expect(screen.getByRole('button', { name: 'Open sidebar' }).hasAttribute('data-sidebar-opener')).toBe(true)
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Control+N')
    fireEvent.focus(button)
    expect(Array.from(screen.getByRole('tooltip').querySelectorAll('kbd'), key => key.textContent)).toEqual(['Ctrl', 'N'])
  })
  it('starts a Session from its one New Session button and reports the click first', () => {
    const b = mountShell()
    expect(screen.getByTestId('custom-brand-mark')).toBeTruthy()
    expect(screen.getByTestId('custom-brand-name')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    expect(b.startSession).toHaveBeenCalledOnce()
    expect(b.trackEntryClick).toHaveBeenCalledExactlyOnceWith({ menu_name: 'new_session', position: 'sidebar' })
    expect(b.trackEntryClick.mock.invocationCallOrder[0]).toBeLessThan(b.startSession.mock.invocationCallOrder[0]!)
  })

  it('offers no New Session control while the access snapshot excludes session/create', () => {
    const startSession = vi.fn()
    const useRemoteAccess = vi.fn((action: string) => action !== 'session/create')
    render(<SidebarRoot
      collapsed={false} width={300} drawer={false} animating={false}
      useSessions={neverHook} useSessionStatus={useSessionStatus} useSessionRetainInfo={neverHook}
      usePanelInfo={usePanelInfo} selectPanel={() => {}} usePanels={selector => selector([])} useEntryPins={selector => selector([])}
      useEntryActions={selector => selector(false)} setPinned={vi.fn()}
      useShortcuts={selector => selector([])}
      useContextMenu={contextMenuHook()} {...responsiveHooks()} {...themeHooks()} useResource={useResource} useWorkspaces={neverHook}
      {...allowAllAccess}
      useRemoteAccess={useRemoteAccess}
      startSession={startSession} toggleSidebar={vi.fn()} requestSearch={vi.fn()} trackEntryClick={vi.fn()} t={t}
      renderFactorySlot={() => null}
      renderSlot={((key: string) => {
        if (key === 'sidebar.brand.mark') return <span data-testid="brand-mark">M</span>
        if (key === 'sidebar.brand.name') return <span data-testid="brand-name">Brand</span>
        return null
      }) as SidebarRootComponentProps['renderSlot']}
    />)

    expect(useRemoteAccess).toHaveBeenCalledWith('session/create')
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    expect(screen.getByTestId('brand-mark')).toBeTruthy()
    expect(screen.getByTestId('brand-name')).toBeTruthy()
    expect(startSession).not.toHaveBeenCalled()
  })

  it('hands the region its wide flag and clamps expandSidebar to the collapsed state', () => {
    const b = mountShell()
    expect(b.regionOwner().wide).toBe(true)
    // The settings seat rides the same wide flag (ui-settings renders the row).
    expect(b.settingsOwner().wide).toBe(true)
    expect(b.footerActionOwner().wide).toBe(true)
    expect(b.sessionActionOwner().wide).toBe(true)
    // The HOC layer receives the New-session row content as its children.
    expect(b.sessionActionChildren()).toBeTruthy()
    // Session actions follow New session inside the same row.
    const newSession = screen.getByRole('button', { name: 'New session' })
    expect(newSession.nextElementSibling).toBe(screen.getByTestId('session-action-seat'))
    // Expanded: the request is a no-op (no accidental collapse).
    b.regionOwner().expandSidebar()
    expect(b.toggleSidebar).not.toHaveBeenCalled()
  })

  it('keeps the region mounted through collapse and expands on its request', () => {
    vi.useFakeTimers()
    const b = mountShell()
    b.rerender({ collapsed: true })
    // Wide content survives the crossfade window, then settles into the rail.
    expect(b.regionOwner()).toMatchObject({ wide: true, collapsed: true })
    vi.advanceTimersByTime(200)
    b.rerender({})
    expect(b.regionOwner().wide).toBe(false)
    expect(b.footerActionOwner().wide).toBe(false)
    expect(b.sessionActionOwner().wide).toBe(false)
    expect(screen.getByTestId('region')).toBeTruthy()
    b.regionOwner().expandSidebar()
    expect(b.toggleSidebar).toHaveBeenCalledOnce()
  })

  it('renders statically collapsed on a cold start (no crossfade classes)', () => {
    const b = mountShell({ collapsed: true })
    expect(b.regionOwner().wide).toBe(false)
    expect(screen.getByTestId('region').closest('[class*="root"]')!.className).not.toMatch(/fading|railIn/)
  })

  it.each([false, true])('returns directly from a closed drawer to the compact layout (previously opened: %s)', (opened) => {
    vi.useFakeTimers()
    const b = mountShell({ drawer: true, collapsed: !opened, width: 280 })
    if (opened) b.rerender({ collapsed: true })
    b.rerender({ drawer: false, collapsed: true, width: 56 })
    expect(b.regionOwner().wide).toBe(false)
    expect(b.settingsOwner().wide).toBe(false)
    expect(screen.getAllByRole('button', { name: 'New session' })).toHaveLength(1)
    const root = screen.getByTestId('region').closest<HTMLElement>('[class*="root"]')!
    expect(root.style.width).toBe('')
    expect(root.className).not.toMatch(/fading|railIn/)
  })

})

describe('frame strip controls', () => {
  it('keeps the strip out of a docked column and repeats it in the drawer that covers the frame', () => {
    const shell = mountShell()
    expect(document.querySelector('[data-window-drag]')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).toBeNull()
    shell.rerender({ drawer: true })
    const strip = document.querySelector<HTMLElement>('[data-window-drag]')!
    const toggle = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(strip.contains(toggle)).toBe(true)
    // Only the frame's own toggle receives the focus a closed sidebar returns.
    expect(toggle.hasAttribute('data-sidebar-opener')).toBe(false)
    fireEvent.click(toggle)
    expect(shell.toggleSidebar).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Search sessions' }))
    expect(shell.requestSearch).toHaveBeenCalledOnce()
  })

  it('wires the closed sidebar controls and reports New Session as a titlebar click', () => {
    const props = makeControls()
    const trackEntryClick = vi.mocked(props.trackEntryClick)
    const startSession = vi.mocked(props.startSession)
    render(<FrameControls {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open sidebar' }))
    expect(props.toggleSidebar).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Search sessions' }))
    expect(props.requestSearch).toHaveBeenCalledOnce()
    expect(trackEntryClick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'New session' }))
    expect(startSession).toHaveBeenCalledOnce()
    expect(trackEntryClick).toHaveBeenCalledExactlyOnceWith({ menu_name: 'new_session', position: 'titlebar' })
    expect(trackEntryClick.mock.invocationCallOrder[0]).toBeLessThan(startSession.mock.invocationCallOrder[0]!)
  })

  it('offers New Session only beside a closed sidebar and with session/create access', () => {
    const { rerender } = render(<FrameControls {...makeControls()} collapsed={false} />)
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
    rerender(<FrameControls {...makeControls()} useRemoteAccess={action => action !== 'session/create'} />)
    expect(screen.getByRole('button', { name: 'Open sidebar' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'New session' })).toBeNull()
  })

  it('shows each effective binding below its control and in ARIA', () => {
    const row = (id: string, keys: readonly string[], aria: string): ShortcutCatalogEntry => ({
      id: id as ShortcutCommandId, label: id, aliases: [], binding: null, modified: false, conflicts: [], issue: null, keys, aria,
    })
    const shortcuts = [row('sidebar.left.toggle', ['⌘', 'B'], 'Meta+B'), row('session.search', ['⌘', 'K'], 'Meta+K')]
    render(<FrameControls {...makeControls()} useShortcuts={selector => selector(shortcuts)} />)
    for (const [name, aria, keys] of [['Open sidebar', 'Meta+B', ['⌘', 'B']], ['Search sessions', 'Meta+K', ['⌘', 'K']]] as const) {
      const button = screen.getByRole('button', { name })
      expect(button.getAttribute('aria-keyshortcuts')).toBe(aria)
      fireEvent.focus(button)
      const tooltip = screen.getByRole('tooltip')
      expect(tooltip.getAttribute('data-side')).toBe('bottom')
      expect(Array.from(tooltip.querySelectorAll('kbd'), key => key.textContent)).toEqual(keys)
      fireEvent.blur(button)
    }
  })

  it('moves the sidebar notification onto the toggle only while the sidebar is closed', () => {
    vi.useFakeTimers()
    const leading = (collapsed: boolean) => <FrameLeading
      {...allowAllAccess} {...makeControls()} collapsed={collapsed}
      useSessions={neverHook} useSessionStatus={neverHook} useSessionRetainInfo={neverHook} useWorkspaces={neverHook}
      usePanelInfo={usePanelInfo} useResource={useResource} useContextMenu={contextMenuHook()} {...responsiveHooks()} {...themeHooks()}
      usePanels={selector => selector([])} useEntryPins={selector => selector([])} useEntryActions={selector => selector(false)}
      selectPanel={vi.fn()} setPinned={vi.fn()}
      renderSlot={() => <Tooltip label="Update — V1.2.3"><span data-testid="badge" /></Tooltip>}
    />
    const { rerender } = render(leading(false))
    expect(screen.queryByTestId('badge')).toBeNull()
    rerender(leading(true))
    const toggle = screen.getByRole('button', { name: 'Open sidebar' })
    fireEvent.pointerEnter(toggle)
    act(() => { vi.advanceTimersByTime(500) })
    expect(screen.getByRole('tooltip').textContent).toBe('Open sidebar')
    // The badge's own bubble replaces the toggle's rather than stacking on it,
    // even after the toggle's longer hover delay has elapsed.
    fireEvent.pointerEnter(screen.getByTestId('badge'))
    act(() => { vi.advanceTimersByTime(500) })
    expect(screen.getAllByRole('tooltip').map(bubble => bubble.textContent)).toEqual(['Update — V1.2.3'])
    fireEvent.pointerLeave(screen.getByTestId('badge'), { relatedTarget: toggle })
    expect(screen.getByRole('tooltip').textContent).toBe('Open sidebar')
    fireEvent.pointerLeave(toggle)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

it('retains drawer content through close and restores focus without entering an editor', () => {
  const opener = document.createElement('button')
  document.body.append(opener)
  try {
    opener.focus()
    expect(document.activeElement).toBe(opener)
    const h = mountShell({ drawer: true })
    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('data-shortcut-modal')).toBe('sidebar')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(dialog.contains(document.activeElement)).toBe(true)
    const region = screen.getByTestId('region')
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(h.toggleSidebar).toHaveBeenCalledOnce()
    h.rerender({ collapsed: true })
    expect(dialog.hasAttribute('aria-modal')).toBe(false)
    expect(document.activeElement).toBe(opener)
    expect(screen.getByTestId('region')).toBe(region)
    expect(h.regionOwner()).toMatchObject({ wide: true, collapsed: true })
  } finally {
    opener.remove()
  }
})

it('moves focus into the drawer from a focused SVG element', () => {
  const opener = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  opener.setAttribute('tabindex', '0')
  document.body.append(opener)
  try {
    opener.focus()
    expect(document.activeElement).toBe(opener)
    mountShell({ drawer: true })
    expect(screen.getByRole('dialog', { name: 'Navigation' }).contains(document.activeElement)).toBe(true)
  } finally {
    opener.remove()
  }
})

it('keeps focus in a foreground dialog when the drawer closes behind it', () => {
  const opener = document.createElement('button')
  document.body.append(opener)
  try {
    opener.focus()
    const h = mountShell({ drawer: true })
    render(<Modal open headless title="Settings" onClose={vi.fn()}><button>Settings control</button></Modal>)
    const control = screen.getByRole('button', { name: 'Settings control' })
    expect(document.activeElement).toBe(control)
    h.rerender({ collapsed: true })
    expect(document.activeElement).toBe(control)
  } finally {
    opener.remove()
  }
})

it('moves focus to the frame toggle when the control that opened the drawer unmounts', () => {
  vi.useFakeTimers()
  render(<button data-sidebar-opener>Open navigation</button>)
  const opener = document.createElement('button')
  document.body.append(opener)
  try {
    opener.focus()
    const h = mountShell({ drawer: true })
    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    expect(dialog.contains(document.activeElement)).toBe(true)
    opener.remove()
    h.rerender({ drawer: false, collapsed: true, width: 56 })
    act(() => { vi.advanceTimersByTime(150) })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open navigation' }))
  } finally {
    opener.remove()
  }
})

it('moves focus from drawer search to the frame toggle before wide content unmounts', () => {
  vi.useFakeTimers()
  render(<button data-sidebar-opener>Open navigation</button>)
  const h = mountShell({ drawer: true, content: <input aria-label="Search" /> })
  screen.getByRole('textbox', { name: 'Search' }).focus()
  h.rerender({ drawer: false, collapsed: true, width: 56 })
  act(() => { vi.advanceTimersByTime(150) })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open navigation' }))
})

it.each(['dialog', 'outside'] as const)('preserves %s focus when a drawer closes into a narrow column without its opener', (destination) => {
  vi.useFakeTimers()
  const opener = document.createElement('button')
  const outside = document.createElement('button')
  document.body.append(opener, outside)
  try {
    opener.focus()
    const h = mountShell({ drawer: true })
    let control: HTMLElement = outside
    if (destination === 'dialog') {
      render(<Modal open headless title="Settings" onClose={vi.fn()}><button>Settings control</button></Modal>)
      control = screen.getByRole('button', { name: 'Settings control' })
    } else {
      outside.focus()
    }
    expect(document.activeElement).toBe(control)
    opener.remove()
    h.rerender({ drawer: false, collapsed: true, width: 56 })
    act(() => { vi.advanceTimersByTime(150) })
    expect(document.activeElement).toBe(control)
  } finally {
    opener.remove()
    outside.remove()
  }
})

it('closes a drawer opened from a focused SVG element', () => {
  const opener = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  opener.setAttribute('tabindex', '0')
  document.body.append(opener)
  try {
    opener.focus()
    expect(document.activeElement).toBe(opener)
    const h = mountShell({ drawer: true })
    const dialog = screen.getByRole('dialog', { name: 'Navigation' })
    expect(dialog.contains(document.activeElement)).toBe(true)
    h.rerender({ collapsed: true })
    expect(dialog.hasAttribute('aria-modal')).toBe(false)
  } finally {
    opener.remove()
  }
})

it.each(['menu', 'outside', 'dialog'] as const)('closes an obscured sidebar menu while preserving %s focus', async (destination) => {
  function Content() {
    const [open, setOpen] = useState(true)
    return <><Menu open={open} onClose={() => { setOpen(false) }} portal
      anchor={<button>View options</button>} items={[{ id: 'flat', label: 'Flat list' }]} />
    {destination === 'dialog' && <Modal open title="Settings" closeLabel="Close" onClose={vi.fn()}><button>Settings control</button></Modal>}
    </>
  }
  render(<><button data-sidebar-opener>Open navigation</button><button>Outside control</button></>)
  const h = mountShell({ content: <Content /> })
  let target: HTMLElement = screen.getByRole('menuitem')
  if (destination === 'outside') target = screen.getByRole('button', { name: 'Outside control' })
  if (destination === 'dialog') target = screen.getByRole('button', { name: 'Settings control' })
  target.focus()
  screen.getByTestId('region').setAttribute('inert', '')
  h.rerender({ drawer: true, collapsed: true })
  await waitFor(() => { expect(screen.queryByRole('menuitem')).toBeNull() })
  expect(document.activeElement).toBe(destination === 'menu'
    ? screen.getByRole('button', { name: 'Open navigation' }) : target)
})

it.each(['menu', 'outside', 'dialog'] as const)('returns global context-menu focus on collapse while preserving %s focus', (destination) => {
  render(<><button data-sidebar-opener>Open navigation</button><button>Outside control</button></>)
  const h = mountShell({ content: <button aria-controls="session-menu">Session actions</button> })
  screen.getByRole('button', { name: 'Session actions' }).focus()
  render(<div role="menu" id="session-menu"><button role="menuitem">Copy</button></div>)
  let target = screen.getByRole('menuitem')
  if (destination === 'outside') target = screen.getByRole('button', { name: 'Outside control' })
  if (destination === 'dialog') {
    render(<Modal open title="Settings" closeLabel="Close" onClose={vi.fn()}><button>Settings control</button></Modal>)
    target = screen.getByRole('button', { name: 'Settings control' })
  }
  target.focus()
  h.rerender({ drawer: true, collapsed: true })
  expect(document.activeElement).toBe(destination === 'menu'
    ? screen.getByRole('button', { name: 'Open navigation' }) : target)
})

it.each([false, true])('moves hidden sidebar focus only to an available opener (%s)', (hasOpener) => {
  render(<button data-sidebar-opener={hasOpener || undefined}>Open navigation</button>)
  const h = mountShell()
  const previous = screen.getByRole('button', { name: 'New session' })
  previous.focus()
  h.rerender({ collapsed: true })
  const expected = hasOpener ? screen.getByRole('button', { name: 'Open navigation' }) : previous
  expect(document.activeElement).toBe(expected)
  if (hasOpener) expect(expected.hasAttribute('data-dsh-automatic-focus')).toBe(true)
})
