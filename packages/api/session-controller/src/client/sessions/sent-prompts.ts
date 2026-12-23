/**
 * Prompts this page sent whose message has not reached the transcript yet. The
 * ids are kept per browser tab, so a reload still recognizes them.
 */
import type { SessionRequestId } from '../../types.ts'

const STORAGE_KEY = 'dsh.sent-prompts'

/** The tab's storage, or undefined outside a browser and where the browser denies it. */
function tabStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage
  } catch (_denied) {
    // A browser that blocks storage throws on access; the ids then last until the reload.
    return undefined
  }
}

function readStored(storage: Storage | undefined): SessionRequestId[] {
  const raw = storage?.getItem(STORAGE_KEY)
  if (raw === undefined || raw === null) return []
  let stored: unknown
  try {
    stored = JSON.parse(raw)
  } catch (_malformed) {
    // Another script wrote this key; start again without its value.
    return []
  }
  return Array.isArray(stored) ? stored.filter((id): id is SessionRequestId => typeof id === 'string') : []
}

/** Request ids of the prompts this browser tab sent. */
export class SentPrompts {
  private readonly storage = tabStorage()
  private readonly ids = new Set(readStored(this.storage))

  /**
   * Remember a prompt this tab is about to send.
   * @param id - the prompt's request id.
   */
  add(id: SessionRequestId): void {
    this.ids.add(id)
    this.save()
  }

  /**
   * Forget a prompt whose message reached the transcript or was never accepted.
   * @param id - the prompt's request id.
   */
  delete(id: SessionRequestId): void {
    if (this.ids.delete(id)) this.save()
  }

  /**
   * Whether this tab sent a message.
   * @param id - request id recorded on a message.
   * @returns whether this tab sent it.
   */
  has(id: SessionRequestId): boolean {
    return this.ids.has(id)
  }

  private save(): void {
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify([...this.ids]))
    } catch (error) {
      console.error('sent prompt ids could not be saved; a message refused after a reload returns when the Session is opened', error)
    }
  }
}
