/**
 * Failures of the terminal client.
 * @module @deepseek-ai/dsh-terminal-client/error
 */
import { HarnessError } from '@deepseek-ai/dsh-error'

/** Machine-routable terminal client failures. */
export type TerminalClientErrorCode =
  /** The launcher did not provide a service the client needs. */
  | 'TERMINAL_CLIENT_SERVICE_UNAVAILABLE'
  /** Standard input or output is not an interactive terminal. */
  | 'TERMINAL_CLIENT_NOT_INTERACTIVE'
  /** The requested working directory does not exist. */
  | 'TERMINAL_CLIENT_DIRECTORY_NOT_FOUND'
  /** The requested Session cannot be chosen. */
  | 'TERMINAL_CLIENT_SESSION_NOT_FOUND'
  /** The Host connection was not established in time. */
  | 'TERMINAL_CLIENT_CONNECTION_TIMEOUT'
  /** A client bundle is not built or not loaded. */
  | 'TERMINAL_CLIENT_BUNDLE_NOT_FOUND'
  /** A client bundle registers itself in a way the module table does not serve. */
  | 'TERMINAL_CLIENT_BUNDLE_INVALID'
  /** The path to attach is not a regular file. */
  | 'TERMINAL_CLIENT_ATTACHMENT_NOT_FILE'
  /** The file to attach exceeds the limit for its kind. */
  | 'TERMINAL_CLIENT_ATTACHMENT_TOO_LARGE'

/** Typed terminal client failure; `code` is one {@link TerminalClientErrorCode}. */
export class TerminalClientError extends HarnessError {
  override readonly code: TerminalClientErrorCode

  /**
   * @param message - text the person reads.
   * @param code - failure class.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: TerminalClientErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'TerminalClientError'
    this.code = code
  }
}
