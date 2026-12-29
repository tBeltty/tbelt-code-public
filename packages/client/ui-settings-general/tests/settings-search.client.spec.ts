/** What the Settings search lists, in the copy each option's owner registered. */
import { expect, it } from 'vitest'
import { en } from '../src/client/locales.ts'
import { settingsPages, type SettingsItems, type SettingsTranslate } from '../src/client/settings-pages.ts'
import { settingsSearchEntries } from '../src/client/settings-search.ts'

const t: SettingsTranslate = key => en[key]
const row = (id: string, label?: string) => ({ id, label })
const items: SettingsItems = new Map([
  ['general', { label: 'Preferences', items: [row('language'), row('appearance'), row('font-size'), row('plugin', 'Plugin option'), row('silent')] }],
  ['custom', { label: 'Custom group', items: undefined }],
])
const sections = [
  { id: 'general', order: 0, label: 'General' },
  { id: 'spending', order: 12, label: 'Spending' },
  { id: 'plugin', order: 90, label: 'Plugin page' },
]
/** Dictionaries of the loaded plugins; the shortcut owner is absent, so its keys come back as they went. */
const COPY: Record<string, string> = {
  'settings.locale/language.title': 'Language',
  'settings.theme/appearance.title': 'Appearance',
  'settings.theme/appearance.light': 'Light',
  'settings.theme/appearance.dark': 'Dark',
  'settings.theme/appearance.system': 'System',
  'settings.theme/fontSize.text.title': 'Font size',
  'settings.theme/fontSize.text.description': 'Conversation text',
  'settings.theme/fontFamily.code.title': 'Code font',
  'settings.theme/fontFamily.code.description': 'Code blocks',
  'settings.theme/fontSize.more': 'More font settings',
  'settings.models/spendingNav': 'Spending',
  'settings.models/spendingIntro': 'Counted on this computer',
  'settings.models/spendingMonthlyLimit': 'Monthly limit',
  'settings.models/spendingMonthlyLimitHelp': 'Stops every chat',
}
const entries = settingsSearchEntries(settingsPages(sections, items, t), items, t, (ns, key) => COPY[`${ns}/${key}`] ?? key)
const find = (title: string) => entries.filter(entry => entry.title === title)

it('lists every page once and describes it with the option of the same name', () => {
  expect(entries.filter(entry => entry.id === entry.page).map(entry => entry.title))
    .toEqual(['General', 'Appearance', 'Spending', 'Plugin page'])
  expect(find('Appearance')).toEqual([expect.objectContaining({
    page: 'general.appearance', description: 'Light, Dark, System', reveal: 'Appearance',
  })])
  expect(find('Spending')).toEqual([expect.objectContaining({ page: 'spending', description: 'Counted on this computer' })])
  expect(find('Plugin page')).toEqual([expect.objectContaining({ page: 'plugin', description: '', reveal: undefined })])
})

it('lists each option with its page, its description and the control that unfolds it', () => {
  expect(find('Language')).toEqual([expect.objectContaining({ page: 'general', pageLabel: 'General', reveal: 'Language', expander: undefined })])
  expect(find('Font size')[0]).toMatchObject({ page: 'general.appearance', description: 'Conversation text', expander: undefined })
  expect(find('Code font')[0]).toMatchObject({ page: 'general.appearance', expander: 'More font settings' })
  expect(find('Monthly limit')[0]).toMatchObject({ page: 'spending', description: 'Stops every chat' })
})

it('finds what plugins add by its label and leaves out what has no text', () => {
  expect(find('Plugin option')[0]).toMatchObject({ page: 'general', reveal: 'Plugin option' })
  expect(find('Custom group')[0]).toMatchObject({ page: 'general', reveal: 'Custom group' })
  // The owner of these messages is not loaded.
  expect(entries.some(entry => entry.title.includes('.title'))).toBe(false)
})
