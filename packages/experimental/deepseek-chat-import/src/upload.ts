/**
 * Upload route: one authenticated POST carries the complete export archive,
 * which is staged in an unnamed file of the staging directory, imported from
 * there, and freed when the import ends. The answer streams
 * `application/x-ndjson` progress lines and one outcome line.
 */

import { ExportSourceError } from './archive.ts'
import type { DeepseekChatImportWorkspace } from './importer.ts'
import { stageBody } from './staged-archive.ts'
import type { StagedArchive } from './staged-archive.ts'
import type {
  DeepseekChatImportFailureReason, DeepseekChatImportLine, DeepseekChatImportResponse, DeepseekChatImportResult,
} from './types.ts'

/** The single import slot of the owning service. */
export interface ImportClaim {
  /** Aborted when the owning service unloads. */
  readonly signal: AbortSignal
  /** Free the slot; called exactly once when the request settles. */
  release(): void
}

/** What the route needs from the owning service. */
export interface UploadRouteHandler {
  /** Largest accepted archive, in bytes. */
  readonly maxUploadBytes: number
  /** Directory an archive is staged in while it is imported. */
  readonly stagingDirectory: string
  /**
   * Take the service's single import slot.
   * @returns the claim, or undefined while another import holds it.
   */
  claim(): ImportClaim | undefined
  /**
   * Check that the DeepSeek connection exists before any upload is read.
   * @returns whether an API key for the DeepSeek provider is configured.
   */
  connected(): Promise<boolean>
  /**
   * Resolve the target Workspace.
   * @param workspaceId - id from the request.
   * @returns the Workspace, or undefined when unknown.
   */
  workspace(workspaceId: string): DeepseekChatImportWorkspace | undefined
  /**
   * Import one staged archive.
   * @param archiveFd - descriptor of the staged archive file, which the route closes after the import settles.
   * @param workspace - resolved target.
   * @param onProgress - Sessions imported so far and the Sessions the import tries to write.
   * @param signal - request lifetime joined with the claim.
   * @returns the import summary.
   */
  import(
    archiveFd: number, workspace: DeepseekChatImportWorkspace, onProgress: (done: number, total: number) => void, signal: AbortSignal,
  ): Promise<DeepseekChatImportResult>
  /**
   * Report an import failure that is neither an archive failure nor a cancellation.
   * @param error - the thrown value; the response then ends without an outcome line.
   */
  failed(error: unknown): void
}

/** A successful outcome, as its line carries it. */
type ImportSuccess = Extract<DeepseekChatImportResponse, { ok: true }>

const NDJSON_HEADERS = {
  'content-type': 'application/x-ndjson; charset=utf-8',
  // Compression middleware honors no-transform, so progress lines are not held back.
  'cache-control': 'no-store, no-transform',
  'x-content-type-options': 'nosniff',
}

/**
 * Serve uploads one at a time through the owning service's import slot.
 * @param handler - service operations behind the route.
 * @returns the Fetch handler registered on the Connection route.
 */
export function createUploadRoute(handler: UploadRouteHandler): (request: Request) => Promise<Response> {
  return async (request) => {
    if (mediaTypeOf(request) !== 'application/octet-stream') {
      return new Response('content type must be application/octet-stream', { status: 415 })
    }
    const workspaceId = new URL(request.url).searchParams.get('workspaceId')
    if (workspaceId === null || workspaceId === '') return new Response('workspaceId is required', { status: 400 })
    if (!await handler.connected()) {
      await request.body?.cancel()
      return failure('connection-required', 'connect DeepSeek in Settings, Models, before importing')
    }
    const claim = handler.claim()
    if (claim === undefined) {
      await request.body?.cancel()
      return failure('busy', 'another import is running')
    }
    let streaming = false
    try {
      const workspace = handler.workspace(workspaceId)
      if (workspace === undefined) {
        await request.body?.cancel()
        return failure('workspace-not-found', `workspace ${workspaceId} does not exist`)
      }
      const cancel = new AbortController()
      const signal = AbortSignal.any([claim.signal, request.signal, cancel.signal])
      let archive: StagedArchive | undefined
      try {
        archive = await stageBody(handler.stagingDirectory, request, handler.maxUploadBytes, signal)
      } catch (error) {
        if (error instanceof ExportSourceError) return failure(error.reason, error.message)
        throw error
      }
      if (archive === undefined) return failure('too-large', `the archive exceeds ${handler.maxUploadBytes} bytes`)
      streaming = true
      return answer(handler, claim, cancel, signal, send => importStaged(handler, archive, workspace, send, signal))
    } finally {
      if (!streaming) claim.release()
    }
  }
}

/** Import one staged archive, report its progress as lines, and close the staged file when the import settles. */
async function importStaged(
  handler: Pick<UploadRouteHandler, 'import'>,
  archive: StagedArchive,
  workspace: DeepseekChatImportWorkspace,
  send: (line: DeepseekChatImportLine) => void,
  signal: AbortSignal,
): Promise<{ ok: true; value: DeepseekChatImportResult }> {
  try {
    return { ok: true, value: await handler.import(archive.fd, workspace, (done, total) => { send({ type: 'progress', done, total }) }, signal) }
  } finally {
    await archive.close()
  }
}

function mediaTypeOf(request: Request): string | undefined {
  return request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
}

/**
 * Run one import behind the response body: the lines `run` sends, then one
 * outcome line. Cancelling the body aborts the import; the claim is released
 * when the import settles.
 */
function answer(
  handler: Pick<UploadRouteHandler, 'failed'>,
  claim: ImportClaim,
  cancel: AbortController,
  signal: AbortSignal,
  run: (send: (line: DeepseekChatImportLine) => void) => Promise<ImportSuccess>,
): Response {
  let open = true
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      const send = (line: DeepseekChatImportLine): void => { if (open) controller.enqueue(encodeLine(line)) }
      const end = (): void => {
        if (open) controller.close()
        open = false
      }
      run(send).then(
        (outcome) => {
          send({ type: 'outcome', outcome })
          end()
        },
        (error: unknown) => {
          if (signal.aborted) {
            end()
          } else if (error instanceof ExportSourceError) {
            send(outcomeLine(error.reason, error.message))
            end()
          } else {
            // Not cancelled, so the body is still open.
            handler.failed(error)
            controller.error(error)
            open = false
          }
        },
      ).finally(() => { claim.release() })
    },
    cancel: () => {
      open = false
      cancel.abort()
    },
  })
  return new Response(body, { status: 200, headers: NDJSON_HEADERS })
}

function encodeLine(line: DeepseekChatImportLine): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${JSON.stringify(line)}\n`)
}

function outcomeLine(reason: DeepseekChatImportFailureReason, message: string): DeepseekChatImportLine {
  return { type: 'outcome', outcome: { ok: false, error: { reason, message } } }
}

function failure(reason: DeepseekChatImportFailureReason, message: string): Response {
  return new Response(encodeLine(outcomeLine(reason, message)), { status: 200, headers: NDJSON_HEADERS })
}
