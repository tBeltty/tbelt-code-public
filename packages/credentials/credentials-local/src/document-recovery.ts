/**
 * Failure identity and recovery for a credentials document this build rejects.
 *
 * The module imports neither Cordis nor the provider, so an application's
 * launcher process can identify the failure and move the document aside
 * without loading the plugin that raised it.
 * @module @deepseek-ai/dsh-credentials-local/document-recovery
 */

import { constants, existsSync } from 'node:fs'
import { chmod, open, readdir, rename } from 'node:fs/promises'
import type { FileHandle } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { errorMessage, HarnessError } from '@deepseek-ai/dsh-error'

/**
 * Every machine-routable credentials document failure.
 *
 * - `CREDENTIALS_DOCUMENT_INVALID`: the document exists and this build rejects
 *   its content. The stored credentials are unreadable until a person fixes the
 *   file or moves it aside; the document is left untouched. A document that users
 *   other than its owner can read is rejected the same way, before its content is read.
 * - `CREDENTIALS_DOCUMENT_RESET_FAILED`: {@link resetCredentialsDocument} could
 *   not move the document aside. The document is where it was.
 */
export const CREDENTIALS_DOCUMENT_ERROR_CODES = [
  'CREDENTIALS_DOCUMENT_INVALID',
  'CREDENTIALS_DOCUMENT_RESET_FAILED',
] as const

/** One credentials document failure code. */
export type CredentialsDocumentErrorCode = typeof CREDENTIALS_DOCUMENT_ERROR_CODES[number]

/**
 * Why a document was rejected, without any stored value.
 *
 * - `syntax`: the text is not valid YAML; the position is the first parser error.
 * - `version`: the document declares a layout version this build does not read.
 * - `entry`: one `refs` or `records` entry is not admissible. `key` is its name and is present only when the
 *   name fits the section's grammar; an entry whose name does not is identified by `line` and `column` instead.
 * - `content`: the document is valid YAML in a layout this build does not recognize.
 * - `permissions`: users other than the owner can access the file; its content was not read.
 *   {@link protectCredentialsDocument} corrects it without losing a credential.
 */
export type CredentialsDocumentIssue =
  | { readonly kind: 'syntax'; readonly line?: number; readonly column?: number }
  | { readonly kind: 'version' }
  | {
    readonly kind: 'entry'
    readonly section: 'refs' | 'records'
    readonly key?: string
    readonly line?: number
    readonly column?: number
  }
  | { readonly kind: 'content' }
  | { readonly kind: 'permissions' }

/** A rejected document as it crosses a process boundary: where it is and why it was rejected. */
export interface CredentialsDocumentFailure {
  /** Absolute path of the rejected document. */
  readonly path: string
  readonly issue: CredentialsDocumentIssue
}

/** Appended to every rejection: the two ways to get a working store back. */
const RECOVERY_ADVICE = 'Fix the file, or rename it to start with no saved credentials;'
  + ' sign-ins and API keys then need to be set up again.'

/** Longest entry name carried across a process boundary; a longer one is left out. */
export const MAX_FAILURE_KEY_CHARS = 128

/**
 * What an entry name must match to be shown after a process boundary. The patterns repeat the reference
 * and record-key grammars of `@deepseek-ai/dsh-credentials`, which this module cannot import without
 * loading Cordis; a string outside them may be a secret written where a name belongs.
 */
const ENTRY_NAME_PATTERNS = {
  refs: /^[A-Za-z_][A-Za-z0-9_]*$/,
  records: /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/,
} as const

/** Longest document path accepted from another process. */
const MAX_FAILURE_PATH_CHARS = 4096

/** Typed credentials document failure; `code` is one of {@link CREDENTIALS_DOCUMENT_ERROR_CODES}. */
export class CredentialsDocumentError extends HarnessError {
  override readonly code: CredentialsDocumentErrorCode
  /** Absolute path of the document. */
  readonly path: string
  /** The rejection reason; present exactly when `code` is `CREDENTIALS_DOCUMENT_INVALID`. */
  readonly issue: CredentialsDocumentIssue | undefined

  constructor(
    message: string,
    code: CredentialsDocumentErrorCode,
    details: { path: string; issue?: CredentialsDocumentIssue },
    options?: ErrorOptions,
  ) {
    super(message, code, options)
    this.name = 'CredentialsDocumentError'
    this.code = code
    this.path = details.path
    this.issue = details.issue
  }
}

/**
 * Build the rejection for a document this build cannot read. The caller keeps
 * document text out of `issue` and `description` unless it is an admitted
 * reference name or record key.
 * @param path - absolute path of the document.
 * @param issue - the rejection reason.
 * @param description - what is wrong, in English, ending without recovery advice.
 * @param cause - the lower-level validation error, when another package raised it.
 * @returns the error to throw; its message ends with the recovery advice.
 */
export function invalidCredentialsDocument(
  path: string,
  issue: CredentialsDocumentIssue,
  description: string,
  cause?: unknown,
): CredentialsDocumentError {
  return new CredentialsDocumentError(
    `${description}\n${RECOVERY_ADVICE}`,
    'CREDENTIALS_DOCUMENT_INVALID',
    { path, issue },
    cause === undefined ? undefined : { cause },
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPosition(value: unknown): value is number | undefined {
  return value === undefined || (Number.isSafeInteger(value) && (value as number) > 0)
}

function parseIssue(value: unknown): CredentialsDocumentIssue | undefined {
  if (!isRecord(value)) return undefined
  switch (value['kind']) {
    case 'syntax': {
      const { line, column } = value
      if (!isPosition(line) || !isPosition(column)) return undefined
      return { kind: 'syntax', ...line === undefined ? {} : { line }, ...column === undefined ? {} : { column } }
    }
    case 'version':
      return { kind: 'version' }
    case 'entry': {
      const { section, key, line, column } = value
      if ((section !== 'refs' && section !== 'records') || !isPosition(line) || !isPosition(column)) return undefined
      const named = typeof key === 'string' && key.length <= MAX_FAILURE_KEY_CHARS && ENTRY_NAME_PATTERNS[section].test(key)
      return {
        kind: 'entry', section,
        ...named ? { key } : {}, ...line === undefined ? {} : { line }, ...column === undefined ? {} : { column },
      }
    }
    case 'content':
      return { kind: 'content' }
    case 'permissions':
      return { kind: 'permissions' }
    default:
      return undefined
  }
}

/**
 * Validate a {@link CredentialsDocumentFailure} received from another process.
 * @param value - the received value.
 * @returns the failure with only its declared fields, or `undefined` when the value is not one.
 *   An entry name that is too long or outside its section's grammar is left out.
 */
export function parseCredentialsDocumentFailure(value: unknown): CredentialsDocumentFailure | undefined {
  if (!isRecord(value)) return undefined
  const { path } = value
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_FAILURE_PATH_CHARS) return undefined
  const issue = parseIssue(value['issue'])
  return issue === undefined ? undefined : { path, issue }
}

/**
 * Find a rejected credentials document among an error's causes and aggregated
 * errors. The error is matched by `name` and `code` rather than by class: the
 * provider that raised it may be loaded from another copy of this package.
 * @param error - a startup failure or any error wrapping one.
 * @returns the first rejected document found, as {@link parseCredentialsDocumentFailure} admits it.
 */
export function credentialsDocumentFailureOf(error: unknown): CredentialsDocumentFailure | undefined {
  const seen = new Set<Error>()
  function visit(value: unknown): CredentialsDocumentFailure | undefined {
    if (!(value instanceof Error) || seen.has(value)) return undefined
    seen.add(value)
    if (value.name === 'CredentialsDocumentError' && 'code' in value && value.code === 'CREDENTIALS_DOCUMENT_INVALID') {
      const failure = parseCredentialsDocumentFailure({
        path: 'path' in value ? value.path : undefined,
        issue: 'issue' in value ? value.issue : undefined,
      })
      if (failure !== undefined) return failure
    }
    const nested = visit(value.cause)
    if (nested !== undefined) return nested
    if (value instanceof AggregateError) {
      for (const item of value.errors as unknown[]) {
        const found = visit(item)
        if (found !== undefined) return found
      }
    }
    return undefined
  }
  return visit(error)
}

/**
 * Limit a credentials document to its owner, which corrects a `permissions` rejection. The content is unchanged.
 * @param path - absolute path of the document.
 * @returns after the permission bits are 0600.
 * @throws the filesystem error when the mode cannot be changed, as for a file another user owns.
 */
export async function protectCredentialsDocument(path: string): Promise<void> {
  await chmod(path, 0o600)
}

/** What {@link resetCredentialsDocument} appends to the document's name after `.bak-`. */
const BACKUP_STAMP = /^\d+(?:-\d+)?$/

/**
 * Limit one backup to its owner. The checks and the change use one descriptor, so a name replaced in between
 * cannot redirect the change to another file.
 * @param backup - absolute path that has the name of a backup.
 * @returns false when the file belongs to another user. A link or a directory is no backup and stays as it is.
 */
async function limitBackupToOwner(backup: string): Promise<boolean> {
  let file: FileHandle
  try {
    // O_NONBLOCK: opening a pipe with this name must not wait for a writer.
    file = await open(backup, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (error) {
    // O_NOFOLLOW answers ELOOP for a symbolic link.
    if ((error as NodeJS.ErrnoException).code === 'ELOOP') return true
    throw error
  }
  try {
    const found = await file.stat()
    if (!found.isFile()) return true
    if (found.uid !== process.geteuid?.()) return false
    await file.chmod(0o600)
    return true
  } finally {
    await file.close()
  }
}

/**
 * Limit every backup that {@link resetCredentialsDocument} left beside the document to its owner. Earlier
 * releases kept the document's permission bits, so a backup of an exposed document stayed readable by others.
 * Only regular files of the current user change. Windows has no such bits, so nothing is opened or changed
 * there: the access list of the containing directory applies.
 * @param path - absolute path of the document; its directory may be absent.
 * @returns the backups left as they were because another user owns them or they could not be opened or changed.
 */
export async function protectCredentialsBackups(path: string): Promise<string[]> {
  /* v8 ignore next -- POSIX coverage cannot take the Windows peer; native Windows coverage does. */
  if (process.platform === 'win32') return []
  const directory = dirname(path)
  const prefix = `${basename(path)}.bak-`
  let names: string[]
  try {
    names = await readdir(directory)
  } catch (_unlistable) {
    // An absent directory holds no backup, and reading the document reports any other fault.
    return []
  }
  const backups = names
    .filter(name => name.startsWith(prefix) && BACKUP_STAMP.test(name.slice(prefix.length)))
    .map(name => join(directory, name))
  const results = await Promise.allSettled(backups.map(limitBackupToOwner))
  return backups.filter((_backup, index) => {
    const result = results[index]
    return result?.status !== 'fulfilled' || !result.value
  })
}

/**
 * Move a credentials document aside so the next start finds an empty store.
 * The document is limited to its owner and renamed in its directory under the
 * document's writer lock; its content is unchanged and nothing is deleted. The
 * caller must have stopped the provider that reads the document: a running
 * provider would publish the empty store at once.
 * @param path - absolute path of the document.
 * @returns the backup path, `<path>.bak-<Unix milliseconds>` with an ordinal suffix on collision, or `undefined` when no document exists.
 * @throws {CredentialsDocumentError} `CREDENTIALS_DOCUMENT_RESET_FAILED` when the document could not be moved; it is still at `path`.
 */
export async function resetCredentialsDocument(path: string): Promise<string | undefined> {
  try {
    return await withFileLock(path, async () => {
      // The lock was just created beside the document, so its directory is readable and a failed
      // probe means absence; a name the rename cannot use fails there and is reported.
      if (!existsSync(path)) return undefined
      const base = `${path}.bak-${String(Date.now())}`
      let backup = base
      // The writer lock keeps every provider from creating the chosen name before the rename.
      for (let ordinal = 1; existsSync(backup); ordinal++) backup = `${base}-${String(ordinal)}`
      // A file another user owns keeps its mode. It is still moved so the application can start, and
      // the provider names it on every start through `protectCredentialsBackups`.
      await Promise.allSettled([chmod(path, 0o600)])
      await rename(path, backup)
      return backup
    })
  } catch (error) {
    throw new CredentialsDocumentError(
      `credentials-local: could not move ${path} aside: ${errorMessage(error)}`,
      'CREDENTIALS_DOCUMENT_RESET_FAILED',
      { path },
      { cause: error },
    )
  }
}
