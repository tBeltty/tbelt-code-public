/**
 * Failures of the memory entry store.
 * @module @deepseek-ai/dsh-memory-storage/errors
 */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** Machine-routable memory store failures. */
export type MemoryStorageErrorCode =
  /** The storage domain has not opened; wait for the service to start. */
  | 'MEMORY_UNAVAILABLE'
  /** A project-scope write names neither a project root nor a directory. */
  | 'MEMORY_INVALID_SCOPE'
  /** The entry's topic file does not exist. */
  | 'MEMORY_FILE_NOT_FOUND'
  /** A topic file has no valid frontmatter; repair or delete the file. */
  | 'MEMORY_FILE_CORRUPT'

/** Typed memory store failure; `code` is one {@link MemoryStorageErrorCode}. */
export class MemoryStorageError extends HarnessError {
  override readonly code: MemoryStorageErrorCode

  /**
   * @param message - what failed.
   * @param code - failure class.
   */
  constructor(message: string, code: MemoryStorageErrorCode) {
    super(message, code)
    this.name = 'MemoryStorageError'
    this.code = code
  }
}
