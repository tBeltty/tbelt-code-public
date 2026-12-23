/** Failures the Desktop shell reports about its Host connection, its windows and its configuration. */
import { HarnessError } from '@deepseek-ai/dsh-error'

/** Machine-routable Desktop shell failures. */
export type DesktopShellErrorCode =
  /** The Host refused the launch URL that authenticates the shell. */
  | 'DESKTOP_HOST_AUTHENTICATION_FAILED'
  /** The Host answered a request with an HTTP or RPC failure. */
  | 'DESKTOP_HOST_REQUEST_FAILED'
  /** The Host answered with data the shell cannot read. */
  | 'DESKTOP_HOST_INVALID_RESPONSE'
  /** No Host is running, or it is stopping. */
  | 'DESKTOP_HOST_UNAVAILABLE'
  /** The Host process ended while the shell still needed it. */
  | 'DESKTOP_HOST_STOPPED'
  /** A frame the shell does not own called a privileged channel. */
  | 'DESKTOP_SENDER_REJECTED'
  /** A Desktop setting is out of range. */
  | 'DESKTOP_INVALID_CONFIG'

/** Typed Desktop shell failure; `code` is one {@link DesktopShellErrorCode}. */
export class DesktopShellError extends HarnessError {
  override readonly code: DesktopShellErrorCode

  /**
   * @param message - What failed; startup and update screens can show it.
   * @param code - Failure class.
   */
  constructor(message: string, code: DesktopShellErrorCode) {
    super(message, code)
    this.name = 'DesktopShellError'
    this.code = code
  }
}
