/**
 * The frame strip's right-panel toggle. It stays in one place while the panel opens and closes, so
 * a click or key press never moves focus.
 * @see [The panel toggle](../../../README.md#the-panel-toggle)
 */
import type { ReactNode } from 'react'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconPanelLeftOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
// Type-only: pulls the frame's shell.trailing slot declaration.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import css from './PanelToggle.module.css'

/** What the toggle reads and does, bound to the Session on screen. */
export interface PanelToggleInjected {
  readonly hooks: {
    /** Whether that Session's panel is expanded; `undefined` while no Session is on screen. */
    readonly expansion: HostObservable<boolean | undefined>
    readonly shortcuts: HostObservable<readonly ShortcutCatalogEntry[]>
  }
  /** Expand or collapse that Session's panel; nothing happens without one. */
  readonly togglePanel: () => void
}

/** The toggle's props: the strip seat, its injected share, and copy. */
export type PanelToggleProps =
  PropsRuntime<'shell.trailing'> & InjectFace<PanelToggleInjected> & PropsLocale<'sidebarRight'>

/**
 * Render the toggle for the Session on screen.
 * @param props - composed slot props.
 * @returns the button, or null while a global panel or no Session fills the main column.
 */
export function PanelToggle({ useExpansion, useShortcuts, togglePanel, t }: PanelToggleProps): ReactNode {
  const expanded = useExpansion(value => value)
  const shortcut = useShortcuts(entries => entries.find(entry => entry.id === 'sidebar.right.toggle'))
  if (expanded === undefined) return null
  return (
    <Tooltip label={expanded ? t('chrome.collapse') : t('chrome.expand')} shortcutKeys={shortcut?.keys}
      side="bottom" align="end" delayMs={500} portal>
      <button
        type="button"
        className={css.button}
        aria-label={expanded ? t('chrome.collapseAria') : t('chrome.expandAria')}
        aria-keyshortcuts={shortcut?.aria}
        data-sidebar-right-toggle={expanded ? '' : undefined}
        data-sidebar-right-expand={expanded ? undefined : ''}
        onClick={togglePanel}
      >
        <IconPanelLeftOutlineRegular className={css.icon} size={16} />
      </button>
    </Tooltip>
  )
}
