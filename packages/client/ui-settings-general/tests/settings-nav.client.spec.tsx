// @vitest-environment jsdom
/** Settings navigation: titled groups, the search over every option, and one view at a time in a narrow window. */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { bindSnapshotSelector, makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { en } from '../src/client/locales.ts'
import { settingsPageIcon } from '../src/client/settings-page-icon.tsx'
import { SettingsPageContext } from '../src/client/settings-parts.tsx'
import type { SettingsItems } from '../src/client/settings-pages.ts'
import { SettingsNavList, useSettingsNavigation } from '../src/client/SettingsNav.tsx'
import { createSettingsShellStore } from '../src/client/shell-store.ts'

beforeEach(() => { Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() }) })
afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

const items: SettingsItems = new Map([
  ['general', { label: 'Preferences', items: [{ id: 'language', label: undefined }, { id: 'appearance', label: undefined }] }],
])
const sections = [
  { id: 'general', order: 0, label: 'General' },
  { id: 'models', order: 10, label: 'Models' },
  { id: 'plugin', order: 90, label: 'Plugin page' },
]
const COPY: Record<string, string> = {
  'language.title': 'Language', 'appearance.title': 'Appearance', 'appearance.light': 'Light', 'appearance.dark': 'Dark',
  'appearance.system': 'System', 'nav': 'Models', 'intro': 'API keys', 'addCustom': 'Custom model API',
}

/** The shell's panel, reduced to the navigation and the page it opens. */
function mount(starts = false) {
  const store = createSnapshotStore(starts)
  const useNarrow = bindSnapshotSelector(store)
  const shell = createSettingsShellStore().create()
  act(() => { shell.actions.open() })
  const t = makeTranslate(en)
  const optionText = (_namespace: string, key: string): string => COPY[key] ?? key
  const useStore = bindSnapshotSelector(shell)
  const useMediaQuery = () => useNarrow(value => value)
  function Panel() {
    const activeId = useStore(state => state.activeId)
    const navigation = useSettingsNavigation(sections, {
      useItems: select => select(items), useStore, useMediaQuery, actions: shell.actions, t, optionText,
    })
    const active = navigation.rows.find(row => row.id === activeId)?.id ?? 'general'
    return (
      <div role="dialog">
        <SettingsNavList className="list" navigation={navigation} active={active}>
          {navigation.rows.map(row => (
            <button key={row.id} type="button" aria-current={row.id === active ? 'true' : undefined}
              onClick={() => { navigation.select(row.id) }}>{row.label}</button>
          ))}
        </SettingsNavList>
        {navigation.page('gone', section => <i>{section}</i>)}
        <div key={active} data-settings-page="">
          {navigation.page(active, section => (
            <SettingsPageContext.Consumer>{page => <><h2>{`${section} as ${page}`}</h2><div>Language</div><button type="button">Automatic</button></>}</SettingsPageContext.Consumer>
          ))}
        </div>
      </div>
    )
  }
  render(<Panel />)
  return Object.assign(shell, { resize: (narrow: boolean) => { act(() => { store.set(narrow) }) } })
}

const search = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search settings' })
const type = (value: string) => { fireEvent.change(search(), { target: { value } }) }
const results = () => screen.queryAllByRole('listitem').map(item => item.textContent)

it('groups the pages under titles and skips empty groups', () => {
  mount()
  const names = (group: string) => within(screen.getByRole('group', { name: group })).getAllByRole('button').map(cell => cell.textContent)
  expect(names('Preferences')).toEqual(['General', 'Appearance'])
  expect(names('Agent')).toEqual(['Models'])
  expect(names('Other')).toEqual(['Plugin page'])
  expect(screen.queryByRole('group', { name: 'Connections' })).toBeNull()
})

it('renders the owning section and tells it which page is open', () => {
  mount()
  // A page that has just left the list still names itself.
  expect(document.querySelector('i')?.textContent).toBe('gone')
  expect(screen.getByRole('heading').textContent).toBe('general as general')
  fireEvent.click(screen.getByRole('button', { name: 'Appearance' }))
  expect(screen.getByRole('heading').textContent).toBe('general as general.appearance')
  fireEvent.click(screen.getByRole('button', { name: 'Models' }))
  expect(screen.getByRole('heading').textContent).toBe('models as models')
})

it('finds an option by its title or description and focuses its control', () => {
  mount()
  type('langu')
  expect(results()).toEqual(['LanguageGeneral'])
  type('dark')
  expect(results()).toEqual(['Appearance'])
  type('Language')
  fireEvent.click(screen.getByRole('button', { name: /^Language/ }))
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Automatic' }))
  expect(screen.getByRole('button', { name: /^Language/ }).getAttribute('aria-current')).toBe('true')
})

it('opens the page alone when its option needs another choice first', () => {
  mount()
  type('custom model')
  fireEvent.click(screen.getByRole('button', { name: /^Custom model API/ }))
  expect(screen.getByRole('heading').textContent).toBe('models as models')
  expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Automatic' }))
})

it('says when nothing matches, and clears the search', () => {
  mount()
  type('zzz')
  expect(screen.getByRole('status').textContent).toBe('No settings match your search.')
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
  expect(search().value).toBe('')
  expect(document.activeElement).toBe(search())
  expect(screen.getByRole('group', { name: 'Preferences' })).toBeTruthy()
})

it('works from the keyboard and leaves composition and an empty search alone', () => {
  mount()
  // Nothing to clear: the panel keeps this Escape.
  expect(fireEvent.keyDown(search(), { key: 'Escape' })).toBe(true)
  type('models')
  expect(fireEvent.keyDown(search(), { key: 'Escape', isComposing: true })).toBe(true)
  expect(search().value).toBe('models')
  fireEvent.keyDown(search(), { key: 'ArrowDown' })
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Models' }))
  fireEvent.keyDown(search(), { key: 'a' })
  fireEvent.keyDown(search(), { key: 'Enter' })
  expect(screen.getByRole('heading').textContent).toBe('models as models')
  expect(fireEvent.keyDown(search(), { key: 'Escape' })).toBe(false)
  expect(search().value).toBe('')
  type('zzz')
  fireEvent.keyDown(search(), { key: 'Enter' })
  expect(screen.getByRole('heading').textContent).toBe('models as models')
})

it('shows the list first in a narrow window, then the page with a way back', () => {
  const shell = mount(true)
  expect(document.querySelector('[data-settings-view]')?.getAttribute('data-settings-view')).toBe('list')
  fireEvent.click(screen.getByRole('button', { name: 'Models' }))
  expect(document.querySelector('[data-settings-view]')?.getAttribute('data-settings-view')).toBe('page')
  const back = screen.getByRole('button', { name: 'Settings' })
  expect(document.activeElement).toBe(back)
  fireEvent.click(back)
  expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Models' }))
  // A page requested elsewhere replaces the list.
  act(() => { shell.actions.openSection('plugin') })
  expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy()
})

it('keeps the focus of the page while the window crosses the narrow width', () => {
  const shell = mount()
  fireEvent.click(screen.getByRole('button', { name: 'Models' }))
  const control = screen.getByRole('button', { name: 'Automatic' })
  control.focus()
  shell.resize(true)
  expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy()
  expect(document.activeElement).toBe(control)
  shell.resize(false)
  expect(document.activeElement).toBe(control)
})

it('draws a glyph for every page it names and none for the others', () => {
  const ids = ['general.appearance', 'general.conversation', 'general.shortcuts', 'general.notifications', 'web-search', 'permissions', 'browser']
  render(<>{ids.map(id => <i key={id}>{settingsPageIcon(id)}</i>)}</>)
  expect(document.querySelectorAll('i > svg')).toHaveLength(ids.length)
  expect(settingsPageIcon('models')).toBeUndefined()
})
