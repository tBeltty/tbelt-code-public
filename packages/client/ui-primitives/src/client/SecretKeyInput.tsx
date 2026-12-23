// SecretKeyInput: write-only API-key control shared by every place a key is entered.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from './Button.tsx'
import { IconEyeOffOutlineRegular, IconEyeOutlineRegular } from './icons/index.tsx'
import css from './SecretKeyInput.module.css'
import { StateDot } from './StateDot.tsx'

/** Copy the owning form supplies; the control ships no strings of its own. */
export interface SecretKeyInputLabels {
  /** Accessible name of the input. */
  input: string
  /** Placeholder while no key is stored. */
  placeholder: string
  /** Status text while a key is stored, e.g. "API key configured". */
  configured: string
  /** Button that opens the input to rotate the stored key. */
  replace: string
  /** Button that closes the input again, discarding the typed draft. */
  cancel: string
  /** Names of the button that shows and hides the typed draft; absent leaves the button out. */
  reveal?: { readonly show: string; readonly hide: string } | undefined
}

/** Props of {@link SecretKeyInput}. */
export interface SecretKeyInputProps {
  /** Input id, so an external `<label htmlFor>` can name the control. */
  id?: string | undefined
  /** Typed draft; empty means "write nothing". */
  value: string
  /** Stage a new draft. */
  onChange: (value: string) => void
  /** Whether the Host reports a stored key. The key itself never reaches the page. */
  configured: boolean
  /** Copy for the control. */
  labels: SecretKeyInputLabels
  /** Message shown instead of the control when the key is supplied by the launch environment. */
  lockedLabel?: string | undefined
  /** Whether the current draft fails validation. */
  invalid?: boolean | undefined
  /** Whether a key is mandatory, which applies to the input only. */
  required?: boolean | undefined
  /** Focus the input on mount. */
  autoFocus?: boolean | undefined
  /** Whether editing is disabled. */
  disabled?: boolean | undefined
}

/** Button that shows or hides the typed draft. */
function RevealButton({ labels, shown, disabled, onToggle }: {
  readonly labels: NonNullable<SecretKeyInputLabels['reveal']>
  readonly shown: boolean
  readonly disabled: boolean | undefined
  readonly onToggle: () => void
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={shown ? labels.hide : labels.show}
      aria-pressed={shown}
      disabled={disabled}
      onClick={onToggle}
    >
      {shown ? <IconEyeOffOutlineRegular size={16} /> : <IconEyeOutlineRegular size={16} />}
    </Button>
  )
}

/**
 * Render a stored key as a status row with a Replace button, or the password
 * input when no key is stored, the user pressed Replace, or a draft exists.
 * A blank draft writes nothing, so pressing Replace and then Cancel leaves the
 * stored key untouched. With `labels.reveal`, a button shows the typed draft
 * until its next edit; a stored key never appears. The input collapses again when the draft is cleared
 * from outside, which is how a saved form returns to the status row.
 * @param props - draft, stored state, and copy.
 * @returns the status row, the locked notice, or the input.
 */
export function SecretKeyInput(props: SecretKeyInputProps) {
  const { configured, value, labels, onChange } = props
  const [replacing, setReplacing] = useState(false)
  const [revealed, setRevealed] = useState<string | undefined>()
  const typed = useRef(false)
  const previous = useRef(value)
  useEffect(() => {
    // A draft emptied by the parent (not by the user's own edit) means the
    // form was saved or reset, so the row goes back to the configured state.
    if (previous.current.length > 0 && value.length === 0 && !typed.current) setReplacing(false)
    previous.current = value
    typed.current = false
  }, [value])
  const replace = useCallback(() => { setReplacing(true) }, [])
  // An edit hides the draft again, because the shown text no longer matches it.
  const shown = value.length > 0 && revealed === value
  const toggle = useCallback(() => { setRevealed(shown ? undefined : value) }, [shown, value])
  const cancel = useCallback(() => {
    typed.current = true
    onChange('')
    setReplacing(false)
  }, [onChange])

  if (props.lockedLabel !== undefined) {
    return (
      <div className={css.row} data-state="locked">
        <StateDot state="done" />
        <span className={css.status}>{props.lockedLabel}</span>
      </div>
    )
  }
  if (configured && !replacing && value.length === 0) {
    return (
      <div className={css.row} data-state="configured">
        <StateDot state="done" />
        <span className={css.status} role="status">{labels.configured}</span>
        <Button size="sm" variant="outline" disabled={props.disabled} onClick={replace}>
          {labels.replace}
        </Button>
      </div>
    )
  }
  const { reveal } = labels
  return (
    <div className={css.row} data-state="editing">
      <input
        id={props.id}
        className={css.input}
        type={shown ? 'text' : 'password'}
        autoComplete="new-password"
        value={value}
        placeholder={labels.placeholder}
        aria-label={labels.input}
        aria-invalid={props.invalid === true}
        required={props.required === true}
        autoFocus={props.autoFocus === true || replacing}
        disabled={props.disabled}
        onChange={(event) => {
          typed.current = true
          onChange(event.target.value)
        }}
      />
      {reveal !== undefined && value.length > 0
        ? <RevealButton labels={reveal} shown={shown} disabled={props.disabled} onToggle={toggle} />
        : null}
      {configured
        ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={props.disabled}
            onClick={cancel}
          >
            {labels.cancel}
          </Button>
        )
        : null}
    </div>
  )
}
