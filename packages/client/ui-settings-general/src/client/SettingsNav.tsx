/**
 * Settings navigation: pages in titled groups, a search over every option and, in a narrow window, the list and the
 * page one at a time.
 */
import {
  Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode,
} from 'react'
import {
  focusWithoutRing, IconChevronLeftOutlineRegular, IconCloseFillRegular, IconSearchOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { SettingsKey } from './locales.ts'
import { revealOption, type RevealTarget } from './reveal-option.ts'
import type { SettingsRootComponentProps, SettingsSectionRow } from './shell-contract.ts'
import { settingsPages, type SettingsNavGroupId, type SettingsPage } from './settings-pages.ts'
import { SettingsPageContext } from './settings-parts.tsx'
import { settingsSearchEntries, type SettingsSearchEntry } from './settings-search.ts'
import css from './SettingsNav.module.css'

/** Below this width the panel fills the window and shows the list or the page. */
const NARROW = '(max-width: 767px)'

const GROUP_LABELS: Readonly<Record<SettingsNavGroupId, SettingsKey>> = {
  preferences: 'nav.preferences', agent: 'nav.agent', connections: 'nav.connections', other: 'nav.other',
}

/** What the panel shows: the list beside the page, or one of them alone in a narrow window. */
export type SettingsView = 'both' | 'list' | 'page'

/** Navigation state the shell root owns and its panel renders. */
export interface SettingsNavigation {
  readonly rows: readonly SettingsPage[]
  readonly entries: readonly SettingsSearchEntry[]
  readonly view: SettingsView
  readonly t: SettingsRootComponentProps['t']
  /** Open a page. */
  readonly select: (id: string) => void
  /** Return from a page to the list in a narrow window. */
  readonly back: () => void
  /** Render the section behind a page and tell it which page to show. */
  readonly page: (id: string, render: (section: string) => ReactNode) => ReactNode
}

/**
 * Project the registered sections as grouped pages and keep the narrow window's current view.
 * @param sections - registered sections in their own order.
 * @param props - the shell root's hooks, actions and dictionary readers.
 * @returns the navigation the panel renders.
 */
export function useSettingsNavigation(sections: readonly SettingsSectionRow[], props: Pick<SettingsRootComponentProps,
  'useItems' | 'useStore' | 'useMediaQuery' | 'actions' | 't' | 'optionText'>): SettingsNavigation {
  const { useItems, useStore, useMediaQuery, actions, t, optionText } = props
  const items = useItems(value => value)
  const activeId = useStore(state => state.activeId)
  const open = useStore(state => state.open)
  const narrow = useMediaQuery(NARROW)
  const [browsing, setBrowsing] = useState(false)
  useEffect(() => { setBrowsing(false) }, [open, activeId])
  const rows = useMemo(() => settingsPages(sections, items, t), [sections, items, t])
  const entries = useMemo(() => settingsSearchEntries(rows, items, t, optionText), [rows, items, t, optionText])
  const single = activeId === undefined || browsing ? 'list' : 'page'
  return {
    rows, entries, t, view: narrow ? single : 'both',
    select: (id) => { setBrowsing(false); actions.select(id) },
    back: () => { setBrowsing(true) },
    page: (id, render) => (
      <SettingsPageContext value={id}>{render(rows.find(row => row.id === id)?.section ?? id)}</SettingsPageContext>
    ),
  }
}

/** One navigation group with its heading. */
function NavGroup({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  const id = useId()
  return (
    <div role="group" className={css.group} aria-labelledby={id}>
      <div id={id} className={css.heading}>{label}</div>
      {children}
    </div>
  )
}

/** The search results, or the notice that there are none. */
function Results({ found, active, t, onOpen }: {
  readonly found: readonly SettingsSearchEntry[]
  readonly active: string | undefined
  readonly t: SettingsNavigation['t']
  readonly onOpen: (entry: SettingsSearchEntry) => void
}) {
  if (found.length === 0) return <p className={css.empty} role="status">{t('search.empty')}</p>
  return (
    <ul className={css.results} aria-label={t('search.results')}>
      {found.map(entry => (
        <li key={entry.id}>
          <button type="button" className={css.result} aria-current={entry.page === active ? 'true' : undefined}
            onClick={() => { onOpen(entry) }}>
            <span className={css.resultTitle}>{entry.title}</span>
            {entry.title !== entry.pageLabel && <span className={css.resultPage}>{entry.pageLabel}</span>}
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Render the search field and the page list, or the way back to them.
 * @param props - the shell's list class, navigation state, active page id, and one rendered cell per page.
 * @returns the navigation content.
 */
export function SettingsNavList({ className, navigation, active, children }: {
  readonly className: string | undefined
  readonly navigation: SettingsNavigation
  readonly active: string | undefined
  readonly children: readonly ReactNode[]
}) {
  const { rows, entries, view, t, select, back } = navigation
  const root = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<RevealTarget | undefined>()
  const index = useMemo(() => new TextSearchIndex(entries, entry => ({
    fuzzy: [entry.title], substring: [entry.description, entry.pageLabel],
  })), [entries])
  const searching = query.trim() !== ''
  const found = useMemo(() => searching ? index.search(query) : [], [index, query, searching])

  const shown = useRef(view)
  useEffect(() => {
    if (shown.current === view) return
    shown.current = view
    // The control that had focus left with the previous view. A field of the page keeps it while the window is resized.
    if (document.activeElement !== document.body) return
    const next = root.current?.querySelector<HTMLElement>(view === 'page' ? '[data-settings-back]' : '[aria-current="true"]')
    if (next) focusWithoutRing(next)
  }, [view])

  useEffect(() => {
    const page = root.current?.closest('[role="dialog"]')?.querySelector<HTMLElement>('[data-settings-page]')
    if (target === undefined || !page) return
    return revealOption(page, target, () => { setTarget(undefined) })
  }, [target, active])

  const openEntry = useCallback((entry: SettingsSearchEntry): void => {
    select(entry.page)
    setTarget(entry.reveal === undefined ? undefined : { reveal: entry.reveal, expander: entry.expander })
  }, [select])
  const clear = (): void => {
    setQuery('')
    input.current?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing || !searching) return
    if (event.key === 'Escape') {
      // The panel closes on an Escape nobody handled.
      event.preventDefault()
      setQuery('')
    }
    if (event.key === 'Enter' && found[0] !== undefined) openEntry(found[0])
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      root.current?.querySelector<HTMLElement>('ul button')?.focus()
    }
  }

  if (view === 'page') {
    return (
      <div ref={root} className={css.root} data-settings-view={view}>
        <button type="button" className={css.back} data-settings-back="" data-modal-autofocus="" onClick={back}>
          <IconChevronLeftOutlineRegular size={14} />
          {t('title')}
        </button>
      </div>
    )
  }
  return (
    <div ref={root} className={css.root} data-settings-view={view}>
      <div className={css.search}>
        <IconSearchOutlineRegular size={14} />
        <input ref={input} type="text" role="searchbox" className={css.input} aria-label={t('search.label')}
          placeholder={t('search.label')} value={query} onKeyDown={onKeyDown}
          onChange={(event) => { setQuery(event.target.value) }} />
        {query !== '' && (
          <button type="button" className={css.clear} aria-label={t('search.clear')} onClick={clear}>
            <IconCloseFillRegular />
          </button>
        )}
      </div>
      <div className={className}>
        {searching
          ? <Results found={found} active={active} t={t} onOpen={openEntry} />
          : Object.entries(GROUP_LABELS).map(([group, label]) => {
            const cells = rows.flatMap((row, position) =>
              row.group === group ? [<Fragment key={row.id}>{children[position]}</Fragment>] : [])
            return cells.length === 0 ? null : <NavGroup key={group} label={t(label)}>{cells}</NavGroup>
          })}
      </div>
    </div>
  )
}
