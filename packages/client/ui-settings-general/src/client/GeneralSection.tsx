/** General Settings renders registered groups with shared headings and cards. */
import { useId } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './general-styles.ts'
import { PartItemsContext, useGeneralPage } from './settings-parts.tsx'
import type { SettingsItems } from './settings-pages.ts'

/** Winning group identities and resolved labels, in display order. */
export interface GeneralSectionInjected {
  hooks: { groups: ObservableSnapshot<readonly { id: string; label: string }[]>; items: ObservableSnapshot<SettingsItems> }
}

/** Page owner, localized title, group ledger snapshot, and group renderer. */
export type GeneralSectionComponentProps =
  PropsRuntime<'settings.section'> & PropsRenderSlots<'settings.general.group'> &
  PropsLocale<'settings'> & InjectFace<GeneralSectionInjected>

/**
 * Render the registered groups with uniform title, card, and spacing treatments.
 * @param props - page title, ordered group identities, and authorized group renderer.
 * @returns the General Settings page.
 */
export function GeneralSection({ renderSlot, useGroups, useItems, t }: GeneralSectionComponentProps) {
  const { title, parts } = useGeneralPage(useGroups(value => value), useItems(value => value), t)
  const headingId = useId()
  return (
    <div className={css.section}>
      <h2 className={css.title}>{title}</h2>
      {parts.map((group) => {
        const id = `${headingId}-${encodeURIComponent(group.id)}`
        return (
          <section key={group.id} className={css.group} aria-labelledby={id}>
            <h3 id={id} className={group.titled ? css.groupTitle : css.hiddenTitle}>{group.label}</h3>
            <div className={css.card}>
              <PartItemsContext value={group.items}>
                {renderSlot('settings.general.group', {}, { only: group.group })}
              </PartItemsContext>
            </div>
          </section>
        )
      })}
    </div>
  )
}
