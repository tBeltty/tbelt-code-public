// @vitest-environment jsdom
/** The strip's right panel toggle: its state, its shortcut and its element across a toggle. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { allowAllAccess, contextMenuHook, responsiveHooks, themeHooks } from '@deepseek-ai/dsh-client-test-runtime'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ShortcutCatalogEntry, ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import { PanelToggle, type PanelToggleProps } from '../src/client/shell/PanelToggle.tsx'

afterEach(cleanup)
const unused = (): never => { throw new Error('This isolated component does not consume framework hooks') }
const standard: GlobalStandardProps = {
  usePanelInfo: unused, useSessions: unused, useSessionStatus: unused,
  useSessionRetainInfo: unused, useResource: unused, useWorkspaces: unused,
  ...allowAllAccess, useContextMenu: contextMenuHook(), ...responsiveHooks(), ...themeHooks(),
}

/** Mount the toggle for one expansion state; copy is the dictionary's contract, so a key stands for its text. */
function mountToggle(expanded: boolean | undefined, shortcuts: readonly ShortcutCatalogEntry[] = []) {
  const togglePanel = vi.fn()
  const element = (state: boolean | undefined) => {
    const props: PanelToggleProps = {
      ...standard, togglePanel, t: key => key,
      useExpansion: selector => selector(state), useShortcuts: selector => selector(shortcuts),
    }
    return <PanelToggle {...props} />
  }
  const view = render(element(expanded))
  return { view, togglePanel, update: (state: boolean | undefined) => { view.rerender(element(state)) } }
}

describe('PanelToggle', () => {
  it('keeps one focused button through opening and closing', () => {
    const { view, togglePanel, update } = mountToggle(false)
    const button = view.getByRole('button', { name: 'chrome.expandAria' })
    expect(button.hasAttribute('data-sidebar-right-expand')).toBe(true)
    button.focus()
    fireEvent.click(button)
    expect(togglePanel).toHaveBeenCalledOnce()
    update(true)
    expect(view.getByRole('button', { name: 'chrome.collapseAria' })).toBe(button)
    expect(button.hasAttribute('data-sidebar-right-toggle')).toBe(true)
    expect(button.hasAttribute('data-sidebar-right-expand')).toBe(false)
    expect(document.activeElement).toBe(button)
  })

  it('offers nothing while no Session is on screen', () => {
    const { view, update } = mountToggle(undefined)
    expect(view.container.childNodes).toHaveLength(0)
    update(false)
    expect(view.getByRole('button')).toBeTruthy()
  })

  it('shows the configured binding in its hint and in ARIA', async () => {
    const { view } = mountToggle(true, [{ id: 'sidebar.right.toggle' as ShortcutCommandId, label: 'Toggle', aliases: [],
      binding: null, keys: ['Ctrl', 'B'], aria: 'Control+B', modified: true, conflicts: [], issue: null }])
    const button = view.getByRole('button')
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Control+B')
    fireEvent.focus(button)
    const tooltip = await view.findByRole('tooltip')
    expect(tooltip.textContent).toContain('chrome.collapse')
    expect(Array.from(tooltip.querySelectorAll('kbd'), key => key.textContent)).toEqual(['Ctrl', 'B'])
  })
})
