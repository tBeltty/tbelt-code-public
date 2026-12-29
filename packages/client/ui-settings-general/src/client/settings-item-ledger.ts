/** Projects the General groups and their registered rows for navigation, page composition and search. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { resolveSlotLabel, type HostObservable } from '@deepseek-ai/dsh-client-ui-slots/client'
import { compareGroupOrder } from './group-order.ts'
import type { SettingsItems } from './settings-pages.ts'

const GROUPS = 'settings.general.group'

/** The row list of each built-in group. */
const ITEM_SLOTS = {
  general: 'settings.general.item',
  display: 'settings.general.group.display.item',
  interaction: 'settings.general.group.interaction.item',
  notifications: 'settings.general.group.notifications.item',
  data: 'settings.general.group.data.item',
  updates: 'settings.general.group.updates.item',
} as const

const SLOTS = [GROUPS, ...Object.values(ITEM_SLOTS)] as const

/**
 * Observe the General groups and the rows registered in each one.
 * @param ctx - plugin context whose slot registry and locale the projection follows.
 * @returns the source; its snapshot changes only when a registration or the locale does.
 */
export function settingsItemLedger(ctx: Pick<ClientContext, 'slots' | 'locale'>): HostObservable<SettingsItems> {
  const { slots, locale } = ctx
  let versions: readonly number[] = []
  let revision = -1
  let items: SettingsItems = new Map()
  const rowsOf = (group: string) => {
    if (!Object.hasOwn(ITEM_SLOTS, group)) return undefined
    return slots.entriesOfSlot(ITEM_SLOTS[group as keyof typeof ITEM_SLOTS]).toSorted(compareGroupOrder).map(entry => ({
      /* v8 ignore next -- list registrations require an id */
      id: entry.options.id ?? '',
      label: resolveSlotLabel(entry.options.label),
    }))
  }
  return {
    getSnapshot: () => {
      const next = SLOTS.map(name => slots.getVersion(name))
      const current = locale.getSnapshot().revision
      if (revision !== current || next.some((version, index) => version !== versions[index])) {
        versions = next
        revision = current
        items = new Map(slots.entriesOfSlot(GROUPS).toSorted(compareGroupOrder).map((entry) => {
          /* v8 ignore next -- list registrations require an id */
          const id = entry.options.id ?? ''
          return [id, { label: resolveSlotLabel(entry.options.label) ?? id, items: rowsOf(id) }]
        }))
      }
      return items
    },
    subscribe: (listener) => {
      const offs = [...SLOTS.map(name => slots.subscribe(name, listener)), locale.subscribe(listener)]
      return () => { for (const off of offs) off() }
    },
  }
}
