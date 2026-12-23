/**
 * Spending settings section: this month's spend against its limit, the
 * uncounted calls to models without a price, and the monthly limit editor.
 * The month is re-read when the section mounts and after each save.
 */

import { useCallback, useEffect, useId, useState } from 'react'
import type { SpendMonthReading } from '@deepseek-ai/dsh-api-remotes/client'
import { formatNumber, SettingsForm, SettingsValueField } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CommonKeyOf, InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SpendingLimitFace } from './spending-controller.ts'
import type { ModelsKey } from './locales.ts'
import styles from './ModelsSection.module.css'

/** Injected face of the Spending section. */
export interface SpendingSectionInjected extends SpendingLimitFace {
  /**
   * Read this month's figures once accounting has settled.
   * @returns the figures, or undefined when the read fails.
   */
  readMonth: () => Promise<SpendMonthReading | undefined>
  /** Section copy. */
  t: (key: ModelsKey | CommonKeyOf, params?: Record<string, string | number>) => string
}

/** Format a spend figure in US dollars to the cent, with the decimal mark of the language tag `tag`. */
function usd(amount: number, tag: string): string {
  if (amount > 0 && amount < 0.01) return '<$0.01'
  return `$${formatNumber(tag, amount, 2)}`
}

/**
 * Render the Spending section.
 * @param props - the limit form, the month read, and copy.
 * @returns the section.
 */
export function SpendingSection(props: InjectFace<SpendingSectionInjected>) {
  const { t, readMonth, edit, resetField } = props
  const state = props.useSpendingLimit(snapshot => snapshot)
  const [month, setMonth] = useState<SpendMonthReading | undefined>(undefined)
  const fieldId = useId()
  useEffect(() => {
    if (state.saving) return
    let live = true
    void readMonth().then((next) => { if (live && next !== undefined) setMonth(next) })
    return () => { live = false }
  }, [readMonth, state.saving])
  const editLimit = useCallback((text: string) => { edit('monthlyLimitUsd', text) }, [edit])
  const resetLimit = useCallback(() => { resetField('monthlyLimitUsd') }, [resetField])
  const monthly = month?.monthly
  return (
    <div className={styles['section']}>
      <h2 className={styles['title']}>{t('spendingTitle')}</h2>
      <p className={styles['intro']}>{t('spendingIntro')}</p>
      {monthly !== undefined
        && (
          <div className={styles['spendMonth']}>
            <span className={styles['spendMonthLabel']}>{t('spendingMonth')}</span>
            <span className={styles['spendMonthValue']}>
              {monthly.limitUsd === undefined
                ? t('spendingMonthReading', { spent: usd(monthly.spentUsd, t('format.locale')) })
                : t('spendingMonthOfLimit', { spent: usd(monthly.spentUsd, t('format.locale')), limit: usd(monthly.limitUsd, t('format.locale')) })}
            </span>
            {monthly.unpricedCalls > 0
              ? <span className={styles['spendUnpriced']}>{t('spendingUnpriced', { count: monthly.unpricedCalls })}</span>
              : null}
          </div>
        )}
      <SettingsForm
        labels={{
          unavailable: t('spendingUnavailable'), readOnly: t('readOnly'),
          saveFailed: t('saveFailed'), save: t('save'), saving: t('saving'),
        }}
        state={state} onSave={props.save} onDiscard={props.discard}
      >
        <SettingsValueField
          id={fieldId} label={t('spendingMonthlyLimit')} hint={t('spendingMonthlyLimitHelp')}
          placeholder={t('spendingMonthlyLimitPlaceholder')} numeric
          overriddenLabel={t('overridden')} resetLabel={t('reset')} invalidLabel={t('spendingMonthlyLimitInvalid')}
          disabled={!state.writable || state.saving} {...state.monthlyLimitUsd}
          onEdit={editLimit} onReset={resetLimit}
        />
      </SettingsForm>
      <p className={styles['spendHint']}>{t('spendingSessionHint')}</p>
    </div>
  )
}
