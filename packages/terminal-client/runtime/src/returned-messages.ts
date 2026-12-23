/**
 * Messages a policy refused, such as one stopped by a spending limit, on their
 * way back to the terminal's composer. The session's `inbox` projection lists
 * them until the person sends another message.
 * @module @deepseek-ai/dsh-terminal-client/returned-messages
 */
import type { FileUploadPort } from './panel-ports.ts'
import type { ImageRefPort, PromptPartPort, RefusedMessagePort, RemoteResultPort, SessionFacePort } from './ports.ts'

/** One refused message as the composer needs it. */
export interface RefusedMessage {
  readonly id: string
  /** The projection entry, which the claim names. */
  readonly entry: RefusedMessagePort
  /** Its text blocks, joined; empty for a message of attachments alone. */
  readonly text: string
  readonly images: readonly ImageRefPort[]
  /** Whether files went with it; the Host gives them new receipts by message id. */
  readonly files: boolean
}

/** An attachment ready for the next message, and the name to show for it. */
export interface ReturnedAttachment {
  readonly part: PromptPartPort
  readonly name: string
}

function recordOf(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return typeof value === 'object' && value !== null ? value as Readonly<Record<string, unknown>> : undefined
}

/**
 * Read the refused messages. The projection value is wire data, so entries
 * without an id, a source or a content list are skipped.
 * @param inbox - the `inbox` projection value, or undefined before the Host reports it.
 * @returns the refused messages, oldest first.
 */
export function refusedMessages(inbox: unknown): RefusedMessage[] {
  const refused = recordOf(inbox)?.['refused']
  if (!Array.isArray(refused)) return []
  return (refused as unknown[]).flatMap((item) => {
    const message = recordOf(item)
    const id = message?.['id']
    const content = message?.['content']
    const source = recordOf(message?.['source'])
    if (message === undefined || typeof id !== 'string' || typeof source?.['kind'] !== 'string' || !Array.isArray(content)) return []
    const blocks = (content as unknown[]).map(recordOf).filter(block => block !== undefined)
    return [{
      id,
      entry: { ...message, id, source: { ...source, kind: source['kind'] } },
      text: blocks.flatMap(block => block['type'] === 'text' && typeof block['text'] === 'string' ? [block['text']] : []).join(''),
      images: blocks.flatMap(block => block['type'] === 'image' ? [block['attachment'] as ImageRefPort] : []),
      files: blocks.some(block => block['type'] === 'file'),
    }]
  })
}

/**
 * Prepare the attachments of a refused message for the next prompt: images are
 * read back from the Host, and files get new receipts.
 * @param message - the refused message.
 * @param sessionId - the session that refused it.
 * @param session - reads stored images.
 * @param uploads - gives stored files new receipts.
 * @returns prompt parts, images first, or the Host's failure when one attachment cannot be read.
 */
export async function returnedAttachments(
  message: RefusedMessage,
  sessionId: string,
  session: Pick<SessionFacePort, 'readAttachment'>,
  uploads: Pick<FileUploadPort, 'restage'>,
): Promise<RemoteResultPort<readonly ReturnedAttachment[]>> {
  const attachments: ReturnedAttachment[] = []
  for (const stored of await Promise.all(message.images.map(ref => session.readAttachment(ref)))) {
    if (!stored.ok) return stored
    const { mediaType, name = '' } = stored.value.attachment
    const data = Buffer.from(stored.value.data).toString('base64')
    attachments.push({ name: name === '' ? mediaType : name, part: { type: 'image', mediaType, data, ...name === '' ? {} : { name } } })
  }
  if (message.files) {
    const restaged = await uploads.restage(sessionId, message.id)
    if (!restaged.ok) return restaged
    for (const { receiptId, file } of restaged.value.files) attachments.push({ name: file.name, part: { type: 'file', receiptId } })
  }
  return { ok: true, value: attachments }
}
