/** Moves the view and the focus to one option of a Settings page, waiting for a page that loads its options. */

const CONTROL = 'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]'

/** How long a page may take to show its options. */
const PATIENCE_MS = 3_000

/** What to look for: the option's visible name, and the folded region's control when it may be folded. */
export interface RevealTarget {
  readonly reveal: string
  readonly expander: string | undefined
}

/** Find the element that shows exactly this text; a row's own title wins over a heading. */
function labelled(page: HTMLElement, name: string): HTMLElement | undefined {
  const found = [...page.querySelectorAll<HTMLElement>('*')]
    .filter(element => element.childElementCount === 0 && element.textContent.trim() === name)
  return found.find(element => element.closest('h1, h2, h3') === null) ?? found[0]
}

/** Find the control of a named option: the label's own, or the first one of the nearest box around it. */
function controlOf(page: HTMLElement, label: HTMLElement): HTMLElement | null {
  const own = label.closest<HTMLElement>(CONTROL)
  if (own !== null && page.contains(own)) return own
  for (let box = label.parentElement; box !== null && page.contains(box); box = box.parentElement) {
    const control = box.querySelector<HTMLElement>(CONTROL)
    if (control !== null) return control
  }
  return null
}

/**
 * Bring an option into view and focus its control.
 * @param page - the element that holds the rendered page.
 * @param target - the option to find.
 * @param onDone - called once, after the option was found or the wait ended.
 * @returns a function that stops waiting without calling `onDone`.
 */
export function revealOption(page: HTMLElement, target: RevealTarget, onDone: () => void): () => void {
  const unfold = (): HTMLElement | undefined => {
    [...page.querySelectorAll<HTMLElement>('[aria-expanded="false"]')]
      .find(element => element.getAttribute('aria-label') === target.expander)?.click()
    // The region may have opened before the click returned.
    return labelled(page, target.reveal)
  }
  const attempt = (): boolean => {
    const label = labelled(page, target.reveal) ?? unfold()
    if (label === undefined) return false
    label.scrollIntoView({ block: 'center', inline: 'nearest' })
    controlOf(page, label)?.focus({ preventScroll: true })
    return true
  }
  if (attempt()) {
    onDone()
    return () => {}
  }
  const observer = new MutationObserver(() => {
    if (!attempt()) return
    stop()
    onDone()
  })
  const timeout = window.setTimeout(() => {
    stop()
    onDone()
  }, PATIENCE_MS)
  const stop = (): void => {
    observer.disconnect()
    window.clearTimeout(timeout)
  }
  observer.observe(page, { childList: true, subtree: true, characterData: true })
  return stop
}
