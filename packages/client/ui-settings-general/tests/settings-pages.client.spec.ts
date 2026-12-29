/** Where each option lands: the page map, the groups of the navigation, and what plugins add to them. */
import { describe, expect, it } from 'vitest'
import { en } from '../src/client/locales.ts'
import {
  generalPageTitle, generalParts, settingsPages, type SettingsItems, type SettingsTranslate,
} from '../src/client/settings-pages.ts'

const t: SettingsTranslate = key => en[key]

/** Registered rows by group, labelled only where a case needs it. */
function ledger(groups: Record<string, readonly string[] | undefined>): SettingsItems {
  return new Map(Object.entries(groups).map(([id, rows]) => [id, {
    label: `Group ${id}`, items: rows?.map(row => ({ id: row, label: undefined })),
  }]))
}

/** Every row the desktop application registers. */
const DESKTOP = ledger({
  general: ['language', 'appearance', 'font-size'],
  display: ['permission', 'transcript-view', 'action-cards', 'keep-awake', 'developer-tools', 'performance-usage', 'new-file-preview'],
  interaction: ['composer-enter', 'link-opening', 'shortcuts'],
  notifications: ['desktop-attention'],
  data: ['session-log-deepseek'],
  updates: ['current-version'],
})

const PAGES = ['general', 'general.appearance', 'general.conversation', 'general.shortcuts', 'general.notifications']
const outline = (page: string, items: SettingsItems) => generalParts(page, items, t).map(part => [part.label, part.items])
const section = (id: string, order = 0) => ({ id, order, label: `Section ${id}` })

describe('General pages', () => {
  it('gives every option of the application one place', () => {
    expect(outline('general', DESKTOP)).toEqual([
      ['Language', ['language']],
      ['Message box', ['composer-enter', 'link-opening']],
      ['Application', ['developer-tools', 'keep-awake']],
      ['Data management', ['session-log-deepseek']],
      ['Version and updates', ['current-version']],
    ])
    expect(outline('general.appearance', DESKTOP)).toEqual([['Theme', ['appearance']], ['Text', ['font-size']]])
    expect(outline('general.conversation', DESKTOP)).toEqual([
      ['New sessions', ['permission']],
      ['Chat experience', ['transcript-view', 'action-cards', 'performance-usage']],
      ['Files', ['new-file-preview']],
    ])
    expect(outline('general.shortcuts', DESKTOP)).toEqual([['Keyboard shortcuts', ['shortcuts']]])
    expect(outline('general.notifications', DESKTOP)).toEqual([['Notifications', ['desktop-attention']]])
    const placed = PAGES.flatMap(page => generalParts(page, DESKTOP, t).flatMap(part => part.items?.map(id => `${part.group}/${id}`) ?? []))
    const registered = [...DESKTOP].flatMap(([group, { items }]) => items!.map(item => `${group}/${item.id}`))
    expect(placed.toSorted()).toEqual(registered.toSorted())
  })

  it('leaves the title of a page with one subject to the page', () => {
    expect(generalParts('general.shortcuts', DESKTOP, t).map(part => part.titled)).toEqual([false])
    expect(generalParts('general.appearance', DESKTOP, t).map(part => part.titled)).toEqual([true, true])
    expect(generalPageTitle('general.shortcuts', t)).toBe('Keyboard shortcuts')
    expect(generalPageTitle('missing', t)).toBe('General')
  })

  it('places rows and groups that plugins add', () => {
    const items = ledger({
      general: ['language', 'plugin-default'], display: ['plugin-display'], interaction: ['plugin-interaction'],
      notifications: ['plugin-notice'], custom: undefined,
    })
    expect(outline('general', items)).toEqual([
      ['Language', ['language']], ['Message box', ['plugin-interaction']], ['Preferences', ['plugin-default']],
      ['Group custom', undefined],
    ])
    expect(outline('general.conversation', items)).toEqual([['Chat experience', ['plugin-display']]])
    expect(outline('general.notifications', items)).toEqual([['Notifications', ['plugin-notice']]])
  })

  it('has no cards for a page it does not own', () => {
    expect(generalParts('models', DESKTOP, t)).toEqual([])
  })
})

describe('navigation pages', () => {
  it('orders pages by group and leaves unknown sections in the last one', () => {
    const rows = settingsPages(
      [section('general'), section('models', 10), section('web-search', 15), section('plugin'), section('agent-presets', 20),
        section('remote-connection', 25), section('spending', 12), section('account', -10)], DESKTOP, t,
    )
    expect(rows.map(row => [row.group, row.id, row.section])).toEqual([
      ['preferences', 'account', 'account'],
      ...PAGES.map(id => ['preferences', id, 'general']),
      ['agent', 'models', 'models'], ['agent', 'web-search', 'web-search'], ['agent', 'agent-presets', 'agent-presets'],
      ['agent', 'spending', 'spending'],
      ['connections', 'remote-connection', 'remote-connection'],
      ['other', 'plugin', 'plugin'],
    ])
    expect(rows.find(row => row.id === 'general')?.label).toBe('Section general')
    expect(rows.find(row => row.id === 'general.appearance')?.label).toBe('Appearance')
  })

  it('hides a General page while nothing registers in it, and keeps General itself', () => {
    expect(settingsPages([section('general')], ledger({ general: ['language'] }), t).map(row => row.id)).toEqual(['general'])
    expect(settingsPages([section('general')], new Map(), t).map(row => row.id)).toEqual(['general'])
    expect(settingsPages([], DESKTOP, t)).toEqual([])
  })
})
