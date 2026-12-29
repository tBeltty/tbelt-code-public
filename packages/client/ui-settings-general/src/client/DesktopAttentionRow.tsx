/** General Settings controls for native agent notifications and sleep prevention in the Desktop application. */
import { useCallback, useState } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DesktopAttentionSettings } from '../types.ts'
import css from './DesktopAttentionRow.module.css'

/** Accepted preferences and ordered mutation supplied by the settings owner. */
export interface DesktopAttentionRowInjected {
  hooks: { attention: ObservableSnapshot<DesktopAttentionSettings | undefined> }
  /** The preferences this registration shows. */
  shown: readonly (keyof DesktopAttentionSettings)[]
  update(patch: Partial<DesktopAttentionSettings>): Promise<void>
}

/** The switch of one preference; `onToggle` receives the patch that changes only that preference. */
function AttentionSwitch({ name, checked, disabled, label, onToggle }: {
  name: keyof DesktopAttentionSettings
  checked: boolean
  disabled: boolean
  label: string
  onToggle: (patch: Partial<DesktopAttentionSettings>) => void
}) {
  const change = useCallback((next: boolean) => { onToggle({ [name]: next }) }, [onToggle, name])
  return <Switch checked={checked} disabled={disabled} label={label} onChange={change} />
}

/**
 * Render the toggles of the preferences this registration shows.
 * @param props - accepted preferences, the ones to show, writer and localized copy.
 * @returns the General Settings rows, or nothing until the shell reports the preferences.
 */
export function DesktopAttentionRow({ useAttention, shown, update, t }:
  PropsRuntime<'settings.general.group.notifications.item' | 'settings.general.group.display.item'> & PropsLocale<'settings'> & InjectFace<DesktopAttentionRowInjected>) {
  const settings = useAttention(value => value)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const toggle = useCallback((patch: Partial<DesktopAttentionSettings>): void => {
    setFailed(false)
    setBusy(true)
    void update(patch).catch(() => { setFailed(true) }).finally(() => { setBusy(false) })
  }, [update])
  if (settings === undefined) return null
  const rows = [
    { key: 'notifications', value: settings.notifications, title: t('attention.notifications.title'), description: t('attention.notifications.description') },
    { key: 'notifyWhenFocused', value: settings.notifyWhenFocused, title: t('attention.focused.title'), description: t('attention.focused.description') },
    { key: 'keepAwake', value: settings.keepAwake, title: t('attention.keepAwake.title'), description: t('attention.keepAwake.description') },
  ] as const
  return <>
    {rows.filter(row => shown.includes(row.key)).map(row => <div className={css.row} key={row.key}>
      <div>
        <div className={css.title}>{row.title}</div>
        <div className={css.description}>{row.description}</div>
      </div>
      <AttentionSwitch name={row.key} checked={row.value} disabled={busy} label={row.title} onToggle={toggle} />
    </div>)}
    {failed && <div role="alert">{t('attention.error')}</div>}
  </>
}
