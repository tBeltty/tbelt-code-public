/** The Plugins page's web-search card: it leads to the page in Settings. */
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './WebSearchCard.module.css'

/** What the registration supplies. */
export interface WebSearchPointerFace {
  /** Open the web-search page in Settings. */
  readonly openPage: () => void
}

/** Props the renderer binds for the Plugins card. */
export type WebSearchPointerProps = PropsRuntime<'plugins.item'> & PropsLocale<'settings.webSearch'> & WebSearchPointerFace

/**
 * Render the card's one-liner or its page, as the Plugins page asks.
 * @param props - the view asked for, locale copy, and the way to Settings.
 * @returns the one-liner, or the notice with its button.
 */
export function WebSearchPointer({ view, t, openPage }: WebSearchPointerProps) {
  if (view === 'summary') return t('description')
  return (
    <div className={css.pointer}>
      <p className={css.intro}>{t('moved')}</p>
      <Button variant="outline" size="sm" onClick={openPage}>{t('openPage')}</Button>
    </div>
  )
}
