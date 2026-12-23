/**
 * Browser sign-in for a provider whose subscription can authorize this client,
 * shown beside the API key field. The Host runs the flow and this panel relays
 * what it asks: the page to open, a code to enter, a pasted callback address.
 * A finished sign-in hands control to the owner, which stores the provider
 * profile; the token itself never reaches the page.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type {
  AuthorizationAttemptView, AuthorizationFlowView, AuthorizationMethodView, AuthorizationPromptView,
} from '@deepseek-ai/dsh-api-remotes/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ModelsOperations } from './operations.ts'
import type { en } from './locales.ts'
import styles from './ModelsSection.module.css'
import onboardingStyles from './ProviderOnboardingDialog.module.css'

/** Delay between two reads of a running sign-in. */
const POLL_MS = 1000

/** Props of {@link ProviderSignIn}. */
export interface ProviderSignInProps {
  /** The sign-in flow of this provider. */
  flow: AuthorizationFlowView
  /** The flow method that opens the provider's account page. */
  method: AuthorizationMethodView
  /** Host operations that run and poll the flow. */
  operations: ModelsOperations
  /** Feature copy. */
  t: (key: keyof typeof en) => string
  /** Disable every control (read-only deployment or a save in flight). */
  disabled: boolean
  /** Called once when the sign-in finished and its credential is stored. */
  onSignedIn: () => void
}

/**
 * The page the person must open next, or undefined when the notice carries none.
 * @param attempt - the attempt's latest state.
 * @returns a link only when it is an http(s) address.
 */
function openableUrl(attempt: AuthorizationAttemptView): string | undefined {
  const url = attempt.notice?.url
  if (url === undefined) return undefined
  return /^https?:\/\//i.test(url) ? url : undefined
}

/**
 * Copy a link to the clipboard.
 * @param url - the address to copy.
 * @returns whether the browser granted access; without it the link stays visible to select.
 */
async function writeClipboard(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url)
    return true
  } catch {
    // A browser without clipboard access rejects, or has no clipboard at all.
    return false
  }
}

/** The page to open, beside a button that copies its address. */
function SignInLink({ url, copied, onCopy, t }: {
  url: string
  copied: boolean
  onCopy: (url: string) => void
  t: ProviderSignInProps['t']
}): ReactNode {
  const copy = useCallback(() => { onCopy(url) }, [onCopy, url])
  return (
    <div className={onboardingStyles['setupFooter']}>
      <a className={styles['secondaryButton']} href={url} target="_blank" rel="noopener noreferrer">
        {t('signInOpenPage')}
      </a>
      <Button variant="outline" onClick={copy}>
        {copied ? t('signInLinkCopied') : t('signInCopyLink')}
      </Button>
    </div>
  )
}

/** One offered answer of a choice prompt. */
function SignInOption({ id, label, onChoose }: { id: string; label: string; onChoose: (id: string) => void }): ReactNode {
  const choose = useCallback(() => { onChoose(id) }, [onChoose, id])
  return <Button variant="outline" onClick={choose}>{label}</Button>
}

/** What a running sign-in asks: a choice between options, or a text to enter. */
function SignInPrompt({ attemptId, prompt, answer, onAnswer, onReply, t }: {
  attemptId: string
  prompt: AuthorizationPromptView
  answer: string
  onAnswer: (answer: string) => void
  onReply: (attemptId: string, promptId: string, value: string) => void
  t: ProviderSignInProps['t']
}): ReactNode {
  const promptId = prompt.id
  const typed = answer.trim()
  const inputType = prompt.kind === 'secret' ? 'password' : 'text'
  const choose = useCallback((id: string) => { onReply(attemptId, promptId, id) }, [onReply, attemptId, promptId])
  const submit = useCallback(() => { onReply(attemptId, promptId, typed) }, [onReply, attemptId, promptId, typed])
  return (
    <div className={styles['field']}>
      <span className={styles['fieldLabel']}>{prompt.message}</span>
      {prompt.kind === 'select'
        ? prompt.options.map(option => <SignInOption key={option.id} id={option.id} label={option.label} onChoose={choose} />)
        : (
          <>
            <input
              className={styles['input']}
              type={inputType}
              value={answer}
              placeholder={prompt.placeholder}
              aria-label={prompt.message}
              autoComplete="off"
              onChange={(event) => { onAnswer(event.target.value) }}
            />
            <Button disabled={typed.length === 0} onClick={submit}>{t('signInContinue')}</Button>
          </>
        )}
    </div>
  )
}

/**
 * Render the sign-in button and, while an attempt runs, what it is waiting on.
 * @param props - the flow, host operations and callbacks.
 * @returns the panel.
 */
export function ProviderSignIn(props: ProviderSignInProps): ReactNode {
  const { flow, method, operations, t } = props
  const [attempt, setAttempt] = useState<AuthorizationAttemptView | undefined>(undefined)
  const [starting, setStarting] = useState(false)
  const [failure, setFailure] = useState<string | undefined>(undefined)
  const [answer, setAnswer] = useState('')
  const [copied, setCopied] = useState(false)
  const active = useRef<AuthorizationAttemptView | undefined>(undefined)
  active.current = attempt?.status === 'running' ? attempt : undefined
  const { onSignedIn } = props
  const attemptId = attempt?.id
  const running = attempt?.status === 'running'

  useEffect(() => {
    if (attemptId === undefined || !running) return
    let current = true
    const timer = setInterval(() => {
      void operations.readSignIn(flow.key, attemptId).then((view) => {
        if (!current) return
        if (view === undefined) {
          setAttempt(undefined)
          setFailure(t('signInFailed'))
          return
        }
        setAttempt(view)
      })
    }, POLL_MS)
    return () => {
      current = false
      clearInterval(timer)
    }
  }, [attemptId, flow.key, operations, running, t])

  // Leaving the card while a sign-in runs withdraws it, so no browser callback
  // lands on a card nobody is looking at.
  useEffect(() => () => {
    if (active.current !== undefined) void operations.cancelSignIn(flow.key)
  }, [flow.key, operations])

  const status = attempt?.status
  const reported = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (status === 'authorized') {
      if (reported.current === attemptId) return
      reported.current = attemptId
      onSignedIn()
    }
    else if (status === 'failed') setFailure(attempt?.failure ?? t('signInFailed'))
    else if (status === 'cancelled') setAttempt(undefined)
  }, [attempt?.failure, attemptId, onSignedIn, status, t])

  const begin = useCallback(() => {
    setStarting(true)
    setFailure(undefined)
    setAttempt(undefined)
    void operations.beginSignIn(flow.key, method.id).then((started) => {
      if (started.kind === 'refused') setFailure(started.message)
      else setAttempt(started.attempt)
    }).finally(() => { setStarting(false) })
  }, [operations, flow.key, method.id])
  const cancel = useCallback(() => {
    void operations.cancelSignIn(flow.key).then(() => { setAttempt(undefined) })
  }, [operations, flow.key])
  const reply = useCallback((id: string, promptId: string, value: string) => {
    setAnswer('')
    void operations.answerSignIn(flow.key, id, promptId, value)
  }, [operations, flow.key])
  const copyLink = useCallback((url: string) => {
    void writeClipboard(url).then(setCopied)
  }, [])

  if (status === 'authorized') return <p className={onboardingStyles['status']} role="status">{t('signInDone')}</p>
  if (running) {
    const url = openableUrl(attempt)
    const prompt = attempt.prompt
    return (
      <div className={styles['field']} role="status">
        <p className={onboardingStyles['status']}>{attempt.notice?.message ?? t('signInStarting')}</p>
        {attempt.notice?.code === undefined
          ? null
          : <p className={styles['fieldLabel']}>{t('signInCode').replace('{code}', attempt.notice.code)}</p>}
        {url === undefined ? null : <SignInLink url={url} copied={copied} onCopy={copyLink} t={t} />}
        {prompt === undefined
          ? null
          : <SignInPrompt attemptId={attempt.id} prompt={prompt} answer={answer} onAnswer={setAnswer} onReply={reply} t={t} />}
        <Button variant="outline" onClick={cancel}>{t('signInCancel')}</Button>
      </div>
    )
  }
  const idleLabel = failure === undefined ? method.label : t('signInRetry')
  return (
    <div className={styles['field']}>
      <Button variant="outline" disabled={props.disabled || starting} onClick={begin}>
        {starting ? t('signInStarting') : idleLabel}
      </Button>
      <span className={styles['advancedHint']}>{t('signInHint')}</span>
      {failure === undefined ? null : <p className={styles['error']} role="alert">{failure}</p>}
    </div>
  )
}
