/** Whether a modal dialog is open, for elements outside the dialog that must make room for it. */
import { useSyncExternalStore } from 'react'

let openModals = 0
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function anyModalOpen(): boolean {
  return openModals > 0
}

/**
 * Record one open modal dialog.
 * @returns releases the record; call it once, when the dialog closes or unmounts.
 */
export function holdOpenModal(): () => void {
  openModals += 1
  notify()
  return () => {
    openModals -= 1
    notify()
  }
}

/**
 * Follow whether any recorded modal dialog is open.
 * @returns true while at least one dialog holds a record.
 */
export function useAnyModalOpen(): boolean {
  return useSyncExternalStore(subscribe, anyModalOpen, anyModalOpen)
}
