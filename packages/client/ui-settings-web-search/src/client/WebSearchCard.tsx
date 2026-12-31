/**
 * The web-search page: which provider the agent searches through, and that
 * provider's key — which is written through the credentials domain, never
 * into the settings section, so the literal never rides a response.
 */

import { useCallback } from 'react'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { FailureNotice, SettingsForm, SettingsSecretField, useRetryNotice } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { formLabels, PROVIDER_NAMES, type WebSearchSettingsLocaleKey } from './locales.ts'
import { FREE_SEARCH, type WebSearchCardFace, type WebSearchKeyStatus } from './web-search-card-controller.ts'
import css from './WebSearchCard.module.css'

/** Props the renderer binds for the web-search page. */
export type WebSearchCardProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'settings.webSearch'>
  & InjectFace<WebSearchCardFace>

/** Base id of the provider radio group; each option is `<id>-<provider>`. */
const PROVIDER_GROUP = 'plugin-config-web-search-provider'

/**
 * Render the last key verdict, if any.
 * @param status - the controller's verdict.
 * @param t - the page's locale reader.
 * @returns the status line, or nothing while idle.
 */
function KeyStatus({ status, t }: { status: WebSearchKeyStatus; t: (key: WebSearchSettingsLocaleKey) => string }) {
  switch (status.kind) {
    case 'idle':
      return null
    case 'checking':
      return <p className={css.status} role="status">{t('checking')}</p>
    case 'missing':
      return <p className={css.error} role="status">{t('keyMissing')}</p>
    case 'quota':
      return <p className={css.status} role="status">{t('keyQuota')}<span className={css.detail}>{status.message}</span></p>
    case 'auth':
    case 'error':
      return (
        <p className={css.error} role="status">
          {t(status.kind === 'auth' ? 'keyRejected' : 'keyError')}
          <span className={css.detail}>{status.message}</span>
        </p>
      )
  }
}

/**
 * Render the web-search settings page.
 * @param props - locale copy, the form snapshot, and its actions.
 * @returns the page title and its form.
 */
export function WebSearchCard(props: WebSearchCardProps) {
  const { t, edit } = props
  const state = props.useWebSearchCard(snapshot => snapshot)
  const editApiKey = useCallback((text: string) => { edit('apiKey', text) }, [edit])
  const { message: loadFailure, ...retry } = useRetryNotice(
    state.providersFailed && !state.providersRetrying ? t('providersFailed') : undefined, state.providersRetrying, props.retryProviders,
  )
  const selected = state.providers.find(provider => provider.id === state.provider.text)
  const nameOf = (id: string) => {
    const key = PROVIDER_NAMES[id]
    return key === undefined ? id : t(key)
  }
  const options = [
    { id: FREE_SEARCH, label: t('providerFree'), hint: t('providerFreeHint'), checked: state.free },
    ...state.providers.map(({ id, configured }) => ({
      id, label: nameOf(id), hint: t(configured ? 'apiKeySet' : 'providerNeedsKey'), checked: id === state.provider.text,
    })),
  ]
  return (
    <section className={css.page}>
      <header className={css.pageHeader}>
        <h2 className={css.title}>{t('title')}</h2>
        <p className={css.intro}>{t('description')}</p>
      </header>
      <SettingsForm flushStart labels={formLabels(t)} state={{ ...state, saving: state.saving || state.keyStatus.kind === 'checking' }} onSave={props.save} onDiscard={props.discard}>
        {loadFailure !== undefined && <FailureNotice className={css.loadFailure} message={loadFailure} retryLabel={t('retry')} {...retry} />}
        <fieldset className={css.field} disabled={!state.writable}>
          <legend className={css.label}>{t('provider')}</legend>
          <div className={css.options}>
            {options.map(option => (
              <label key={option.id} className={css.option} htmlFor={`${PROVIDER_GROUP}-${option.id}`}>
                <input
                  id={`${PROVIDER_GROUP}-${option.id}`}
                  type="radio"
                  name={PROVIDER_GROUP}
                  value={option.id}
                  checked={option.checked}
                  aria-label={option.label}
                  aria-describedby={`${PROVIDER_GROUP}-${option.id}-hint`}
                  onChange={() => { props.edit('searchProvider', option.id) }}
                />
                <span className={css.optionText}>
                  <span>{option.label}</span>
                  <span id={`${PROVIDER_GROUP}-${option.id}-hint`} className={css.hint}>{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <p className={css.hint}>{t('providerHint')}</p>
        </fieldset>
        {selected !== undefined
          && (
            <>
              <SettingsSecretField
                id="plugin-config-web-search-key"
                label={`${t('apiKey')} · ${nameOf(selected.id)}`}
                hint={t('apiKeyHint')}
                // The credentials domain accepts a key even when the settings
                // document itself is read-only; a key the process environment
                // supplies is what cannot be written from here.
                disabled={!selected.writable}
                text={state.apiKey.text}
                configured={selected.configured}
                stateLabel={selected.configured ? t('apiKeySet') : t('apiKeyUnset')}
                placeholder={t('apiKeyPlaceholder')}
                replaceLabel={t('apiKeyReplace')}
                cancelLabel={t('apiKeyKeep')}
                onEdit={editApiKey}
              />
              <KeyStatus status={state.keyStatus} t={t} />
            </>
          )}
      </SettingsForm>
    </section>
  )
}
