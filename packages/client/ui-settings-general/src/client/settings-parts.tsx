/** Tells the General section which page Settings shows, and each group which of its rows the current card shows. */
import { Fragment, createContext, useContext, type ReactNode } from 'react'
import { generalPageTitle, generalParts, type GeneralPart, type SettingsItems, type SettingsTranslate } from './settings-pages.ts'

/** The page Settings shows; undefined where another surface renders the section whole. */
export const SettingsPageContext = createContext<string | undefined>(undefined)

/** The rows of the card being rendered; undefined renders the group whole. */
export const PartItemsContext = createContext<readonly string[] | undefined>(undefined)

/**
 * Compose the General section for the page Settings shows.
 * @param groups - registered groups in display order.
 * @param items - registered groups with their rows.
 * @param t - translator of the `settings` dictionary.
 * @returns the page title and its cards; every group whole when no page is selected.
 */
export function useGeneralPage(
  groups: readonly { readonly id: string; readonly label: string }[], items: SettingsItems, t: SettingsTranslate,
): { readonly title: string; readonly parts: readonly GeneralPart[] } {
  const page = useContext(SettingsPageContext)
  if (page === undefined) {
    return {
      title: t('general.nav'),
      parts: groups.map(({ id, label }) => ({ id, group: id, label, titled: true, items: undefined })),
    }
  }
  return { title: generalPageTitle(page, t), parts: generalParts(page, items, t) }
}

/**
 * Render the current card's rows in their registered order.
 * @param render - renders the group's row list, whole or filtered to one row.
 * @returns the rows of the current card, or the whole list outside a card.
 */
export function usePartItems(render: (only?: { readonly only: string }) => ReactNode): ReactNode {
  const ids = useContext(PartItemsContext)
  if (ids === undefined) return render()
  return ids.map(id => <Fragment key={id}>{render({ only: id })}</Fragment>)
}
