/** Sidebar toggle, session search and New Session for the frame's control strip. */
import type { ReactNode } from 'react'
import {
  IconNewChatOutlineRegular, IconPanelLeftOutlineRegular, IconSearchOutlineRegular, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the frame's shell.leading slot declaration.
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SidebarRootInjected } from './contract/slots.ts'
import css from './FrameControls.module.css'

/** Props the strip and the open drawer both supply. */
export interface FrameControlsProps
  extends PropsLocale<'sidebar'>, Pick<PropsRuntime<'shell.leading'>, 'collapsed' | 'useRemoteAccess'>,
  Pick<InjectFace<SidebarRootInjected>,
    'toggleSidebar' | 'startSession' | 'requestSearch' | 'trackEntryClick' | 'useShortcuts'> {
  /** Mark the drawer's own copy, which takes the modal's initial focus instead of the focus a closed sidebar returns. */
  readonly drawer?: boolean
  /** Notification drawn inside the toggle. */
  readonly badge?: ReactNode
}

/** Full props of the `shell.leading` occupant. */
export type FrameLeadingProps =
  PropsRuntime<'shell.leading'>
  & PropsRenderSlots<'sidebar.toggle.badge'>
  & InjectFace<SidebarRootInjected>
  & PropsLocale<'sidebar'>

/**
 * Render the strip's sidebar controls. New Session joins them while the sidebar that holds the full
 * button is closed and the page's access allows `session/create`.
 * @param props - sidebar state, injected actions, the access and shortcut Hooks, and copy.
 * @returns the control group.
 */
export function FrameControls({
  collapsed, drawer = false, badge, toggleSidebar, startSession, requestSearch, trackEntryClick,
  useRemoteAccess, useShortcuts, t,
}: FrameControlsProps) {
  const canStartSession = useRemoteAccess('session/create')
  const toggle = useShortcuts(rows => rows.find(row => row.id === 'sidebar.left.toggle'))
  const search = useShortcuts(rows => rows.find(row => row.id === 'session.search'))
  const create = useShortcuts(rows => rows.find(row => row.id === 'session.new'))
  const toggleLabel = collapsed ? t('toggle.open') : t('toggle.collapse')
  return (
    <div className={css.controls}>
      <Tooltip label={toggleLabel} shortcutKeys={toggle?.keys} side="bottom" delayMs={500} portal>
        <button
          type="button"
          className={css.button}
          data-sidebar-toggle
          data-sidebar-opener={drawer ? undefined : ''}
          data-modal-autofocus={drawer ? '' : undefined}
          aria-label={toggleLabel}
          aria-keyshortcuts={toggle?.aria}
          onClick={() => { toggleSidebar() }}
        >
          <IconPanelLeftOutlineRegular size={16} />
          {badge}
        </button>
      </Tooltip>
      <Tooltip label={t('search.sessions')} shortcutKeys={search?.keys} side="bottom" delayMs={500} portal>
        <button
          type="button"
          className={css.button}
          data-session-search
          aria-label={t('search.sessions')}
          aria-keyshortcuts={search?.aria}
          onClick={() => { requestSearch() }}
        >
          <IconSearchOutlineRegular size={16} />
        </button>
      </Tooltip>
      {collapsed && canStartSession && (
        <Tooltip label={t('session.new.label')} shortcutKeys={create?.keys} side="bottom" delayMs={500} portal>
          <button
            type="button"
            className={css.button}
            aria-label={t('session.new.label')}
            aria-keyshortcuts={create?.aria}
            onClick={() => {
              trackEntryClick({ menu_name: 'new_session', position: 'titlebar' })
              startSession()
            }}
          >
            <IconNewChatOutlineRegular size={16} />
          </button>
        </Tooltip>
      )}
    </div>
  )
}

/**
 * Fill the strip's left end; a closed sidebar moves its notification onto the toggle.
 * @param props - composed slot props.
 * @returns the strip's sidebar controls.
 */
export function FrameLeading({ renderSlot, ...props }: FrameLeadingProps) {
  return <FrameControls {...props} badge={props.collapsed ? renderSlot('sidebar.toggle.badge', {}) : undefined} />
}
