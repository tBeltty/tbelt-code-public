/**
 * Lists what the Settings search finds: every page, and every option by the title and description its owner shows.
 * Copy comes from the owner's dictionary, so a result reads like the option it opens.
 */
import {
  generalParts, type SettingsItems, type SettingsPage, type SettingsTranslate,
} from './settings-pages.ts'

/** Read one message of any registered dictionary; an unknown message returns its key. */
export type SettingsOptionText = (namespace: string, key: string) => string

/** One search result. */
export interface SettingsSearchEntry {
  readonly id: string
  /** The page a result opens. */
  readonly page: string
  readonly pageLabel: string
  readonly title: string
  readonly description: string
  /** Text that names the option on its page; undefined opens the page alone. */
  readonly reveal: string | undefined
  /** Name of the control that shows the option when it starts folded. */
  readonly expander: string | undefined
}

/** Dictionary keys of one option. */
interface OptionKeys {
  readonly ns: string
  readonly title: string
  /** Keys whose texts describe the option. */
  readonly description?: readonly string[]
  readonly expander?: string
  /** False for an option its page shows only after another choice. */
  readonly reveal?: false
}

const THEME = 'settings.theme'
const CHAT = 'chat'
const SETTINGS = 'settings'

const font = (name: string, folded = true): OptionKeys => ({
  ns: THEME, title: `${name}.title`, description: [`${name}.description`], ...folded ? { expander: 'fontSize.more' } : {},
})
const titled = (ns: string, prefix = ''): OptionKeys => ({ ns, title: `${prefix}title`, description: [`${prefix}description`] })

/** Options of General rows, by `<group>/<row id>`. A row without an entry is found by its `label` option. */
const ROW_OPTIONS: Readonly<Record<string, readonly OptionKeys[]>> = {
  'general/language': [{ ns: 'settings.locale', title: 'language.title' }],
  'general/appearance': [{
    ns: THEME, title: 'appearance.title', description: ['appearance.light', 'appearance.dark', 'appearance.system'],
  }],
  'general/font-size': [
    font('fontSize.text', false), font('fontFamily.text'), font('fontFamily.code'), font('fontSize.code'),
    font('fontFamily.terminal'), font('fontSize.terminal'),
  ],
  'display/permission': [titled('settings.permission')],
  'display/transcript-view': [titled(CHAT, 'settings.transcript.'), titled(CHAT, 'settings.collapse.'), titled(CHAT, 'settings.foldedReplies.')],
  'display/performance-usage': [titled(CHAT, 'settings.performance.')],
  'display/action-cards': [titled('actionCards', 'settings.')],
  'display/developer-tools': [titled(SETTINGS, 'developerTools.')],
  'display/keep-awake': [titled(SETTINGS, 'attention.keepAwake.')],
  'interaction/composer-enter': [titled('conversation', 'settings.enter.')],
  'interaction/link-opening': [titled(CHAT, 'settings.links.')],
  'interaction/shortcuts': [{ ns: 'shortcuts', title: 'settings', description: ['description'] }],
  'notifications/desktop-attention': [titled(SETTINGS, 'attention.notifications.'), titled(SETTINGS, 'attention.focused.')],
  'data/session-log-deepseek': [titled('settings.sessionLog')],
}

/** Options of whole sections, by section id. */
const SECTION_OPTIONS: Readonly<Record<string, readonly OptionKeys[]>> = {
  'models': [
    { ns: 'settings.models', title: 'nav', description: ['intro'] },
    { ns: 'settings.models', title: 'addCatalog', reveal: false },
    { ns: 'settings.models', title: 'addCustom', reveal: false },
  ],
  'web-search': [
    { ns: 'settings.webSearch', title: 'title', description: ['description'] },
    { ns: 'settings.webSearch', title: 'provider', description: ['providerFree', 'providerExa', 'providerPerplexity', 'providerBrave', 'providerTavily'] },
    { ns: 'settings.webSearch', title: 'apiKey', description: ['apiKeyHint'], reveal: false },
  ],
  'agent-presets': [
    { ns: 'settings.agentPreset', title: 'nav', description: ['sectionIntro'] },
    { ns: 'settings.agentPreset', title: 'chatSwitch', description: ['chatSwitchHint'] },
    { ns: 'settings.agentPreset', title: 'agentFilesTitle', description: ['agentFilesIntro'] },
  ],
  'spending': [
    { ns: 'settings.models', title: 'spendingNav', description: ['spendingIntro'] },
    { ns: 'settings.models', title: 'spendingMonthlyLimit', description: ['spendingMonthlyLimitHelp'] },
  ],
  'remote-connection': [
    { ns: 'remoteConnection', title: 'addressTitle' },
    { ns: 'remoteConnection', title: 'qrTitle' },
    { ns: 'remoteDevices', title: 'title' },
  ],
}

type OptionCopy = Pick<SettingsSearchEntry, 'title' | 'description' | 'reveal' | 'expander'>

/**
 * List every page and option the search can open.
 * @param pages - navigation pages in display order.
 * @param items - registered General groups and their rows.
 * @param t - translator of the `settings` dictionary.
 * @param text - reader of the other dictionaries.
 * @returns one entry per page, followed by its options; an option named like its page describes that page.
 */
export function settingsSearchEntries(
  pages: readonly SettingsPage[], items: SettingsItems, t: SettingsTranslate, text: SettingsOptionText,
): readonly SettingsSearchEntry[] {
  const copyOf = (option: OptionKeys): readonly OptionCopy[] => {
    const read = (key: string): string => text(option.ns, key)
    const title = read(option.title)
    // The plugin that owns this option is not loaded, so its dictionary answers with the key.
    if (title === option.title) return []
    return [{
      title,
      description: (option.description ?? []).map(read).join(', '),
      reveal: option.reveal === false ? undefined : title,
      expander: option.expander === undefined ? undefined : read(option.expander),
    }]
  }
  const optionsOf = (page: SettingsPage): readonly OptionCopy[] => {
    const parts = generalParts(page.id, items, t)
    if (parts.length === 0) return (SECTION_OPTIONS[page.section] ?? []).flatMap(copyOf)
    return parts.flatMap((part) => {
      if (part.items === undefined) return [{ title: part.label, description: '', reveal: part.label, expander: undefined }]
      return part.items.flatMap((id) => {
        const known = ROW_OPTIONS[`${part.group}/${id}`]
        if (known !== undefined) return known.flatMap(copyOf)
        const label = items.get(part.group)?.items?.find(item => item.id === id)?.label
        return label === undefined ? [] : [{ title: label, description: '', reveal: label, expander: undefined }]
      })
    })
  }
  return pages.flatMap((page) => {
    const options = optionsOf(page)
    const own = options.find(option => option.title === page.label)
    const entry = (copy: OptionCopy, id: string): SettingsSearchEntry => ({ ...copy, id, page: page.id, pageLabel: page.label })
    return [
      entry(own ?? { title: page.label, description: '', reveal: undefined, expander: undefined }, page.id),
      ...options.filter(option => option !== own).map((option, index) => entry(option, `${page.id}/${index}`)),
    ]
  })
}
