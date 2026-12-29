/**
 * Maps Settings content to navigation pages: General is split into short pages, and every page belongs to a
 * navigation group. Sections, groups and rows this map does not name keep a place, so a plugin never loses its options.
 */
import type { SettingsKey } from './locales.ts'
import type { SettingsSectionRow } from './shell-contract.ts'

/** One preference row of a General group: its registration id and optional label. */
export interface SettingsItem {
  readonly id: string
  readonly label: string | undefined
}

/** One General group; `items` is undefined for a group that owns its content instead of a built-in row list. */
export interface SettingsItemGroup {
  readonly label: string
  readonly items: readonly SettingsItem[] | undefined
}

/** General groups by id, in display order. */
export type SettingsItems = ReadonlyMap<string, SettingsItemGroup>

/** Navigation group ids, in display order. */
export type SettingsNavGroupId = 'preferences' | 'agent' | 'connections' | 'other'

/** One navigation entry: a whole section, or one page of General. */
export interface SettingsPage extends SettingsSectionRow {
  /** The `settings.section` entry that renders this page. */
  readonly section: string
  readonly group: SettingsNavGroupId
}

/** One card of a General page. */
export interface GeneralPart {
  readonly id: string
  readonly group: string
  readonly label: string
  /** Whether the card shows its label; a page with one subject names it in its title. */
  readonly titled: boolean
  /** Rows this card shows; undefined renders the whole group. */
  readonly items: readonly string[] | undefined
}

/** The translator of the `settings` dictionary. */
export type SettingsTranslate = (key: SettingsKey) => string

interface PartSpec {
  readonly group: string
  /** Rows this card names. A card without them takes every row of the group that no other card names. */
  readonly items?: readonly string[]
  /** Card title; omitted, the card has no visible title. */
  readonly label?: SettingsKey
}

interface PageSpec {
  readonly id: string
  readonly label: SettingsKey
  readonly parts: readonly PartSpec[]
}

/** The `settings.section` entry that the General pages split. */
export const GENERAL_SECTION = 'general'

const GENERAL_PAGES: readonly PageSpec[] = [
  { id: GENERAL_SECTION, label: 'general.nav', parts: [
    { group: 'general', items: ['language'], label: 'page.language' },
    { group: 'interaction', label: 'page.messageBox' },
    { group: 'display', items: ['developer-tools', 'keep-awake'], label: 'page.application' },
    { group: 'general', label: 'general.group.general' },
    { group: 'data', label: 'general.group.data' },
    { group: 'updates', label: 'general.group.updates' },
  ] },
  { id: 'general.appearance', label: 'page.appearance', parts: [
    { group: 'general', items: ['appearance'], label: 'page.theme' },
    { group: 'general', items: ['font-size'], label: 'page.text' },
  ] },
  { id: 'general.conversation', label: 'page.conversation', parts: [
    { group: 'display', items: ['permission'], label: 'page.newSessions' },
    { group: 'display', label: 'general.group.display' },
    { group: 'display', items: ['new-file-preview'], label: 'page.files' },
  ] },
  { id: 'general.shortcuts', label: 'page.shortcuts', parts: [{ group: 'interaction', items: ['shortcuts'] }] },
  { id: 'general.notifications', label: 'general.group.notifications', parts: [{ group: 'notifications' }] },
]

const PARTS = GENERAL_PAGES.flatMap(page => page.parts)
const MAPPED_GROUPS = new Set(PARTS.map(part => part.group))
const NAMED_ITEMS = new Set(PARTS.flatMap(part => (part.items ?? []).map(id => `${part.group}/${id}`)))

/** Pages of each navigation group, in order. Ids without a registered section take no place. */
const NAV_GROUPS: readonly { readonly id: SettingsNavGroupId; readonly pages: readonly string[] }[] = [
  { id: 'preferences', pages: ['account', ...GENERAL_PAGES.map(page => page.id)] },
  { id: 'agent', pages: ['models', 'web-search', 'agent-presets', 'spending', 'permissions', 'browser'] },
  { id: 'connections', pages: ['remote-connection'] },
]

/**
 * Name one General page.
 * @param pageId - the page to name.
 * @param t - translator of the `settings` dictionary.
 * @returns the page's title; the section's own title for an unknown page.
 */
export function generalPageTitle(pageId: string, t: SettingsTranslate): string {
  return t(GENERAL_PAGES.find(page => page.id === pageId)?.label ?? 'general.nav')
}

/**
 * List the cards of one General page that have rows to show.
 * @param pageId - the page to list.
 * @param items - registered General groups and their rows.
 * @param t - translator of the `settings` dictionary.
 * @returns the page's cards in display order; the first page also carries groups that no page names.
 */
export function generalParts(pageId: string, items: SettingsItems, t: SettingsTranslate): readonly GeneralPart[] {
  const page = GENERAL_PAGES.find(candidate => candidate.id === pageId)
  if (page === undefined) return []
  const parts = page.parts.flatMap((part, index): GeneralPart[] => {
    const registered = items.get(part.group)?.items?.map(item => item.id) ?? []
    const shown = part.items?.filter(id => registered.includes(id))
      ?? registered.filter(id => !NAMED_ITEMS.has(`${part.group}/${id}`))
    if (shown.length === 0) return []
    return [{
      id: `${pageId}/${index}`, group: part.group, label: t(part.label ?? page.label), titled: part.label !== undefined, items: shown,
    }]
  })
  if (pageId !== GENERAL_SECTION) return parts
  const added = [...items].filter(([id]) => !MAPPED_GROUPS.has(id))
  return [...parts, ...added.map(([id, group]) => ({ id, group: id, label: group.label, titled: true, items: undefined }))]
}

/**
 * Project the registered sections as navigation pages.
 * @param sections - registered sections in their own order.
 * @param items - registered General groups and their rows.
 * @param t - translator of the `settings` dictionary.
 * @returns pages ordered by navigation group; a section that no group names goes to `other`.
 */
export function settingsPages(
  sections: readonly SettingsSectionRow[], items: SettingsItems, t: SettingsTranslate,
): readonly SettingsPage[] {
  const place = (row: SettingsSectionRow, section: string): SettingsPage => ({
    ...row, section, group: NAV_GROUPS.find(group => group.pages.includes(row.id))?.id ?? 'other',
  })
  const pages = sections.flatMap((row) => {
    if (row.id !== GENERAL_SECTION) return [place(row, row.id)]
    return GENERAL_PAGES
      .filter(page => page.id === GENERAL_SECTION || generalParts(page.id, items, t).length > 0)
      .map(page => place({ id: page.id, order: row.order, label: page.id === GENERAL_SECTION ? row.label : t(page.label) }, row.id))
  })
  return [
    ...NAV_GROUPS.flatMap(group => group.pages.flatMap(id => pages.filter(page => page.id === id))),
    ...pages.filter(page => page.group === 'other'),
  ]
}
