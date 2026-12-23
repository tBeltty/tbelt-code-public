import { HarnessError } from '@deepseek-ai/dsh-llm'

/** Stable failure classes a manual `/clear` can raise, for command-layer message mapping. */
export type ManualClearErrorCode =
  | 'busy'
  | 'cancelled'
  | 'commit'
  | 'persistence'

/** One classified `/clear` failure, distinguishing expected outcomes from defects. */
export class ManualClearError extends HarnessError {
  override readonly code: ManualClearErrorCode

  /**
   * Create one classified clear failure.
   * @param code - stable failure class.
   * @param message - backend diagnostic retained as the Error message.
   * @param options - optional original failure.
   */
  constructor(
    code: ManualClearErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, code, options)
    this.name = 'ManualClearError'
    this.code = code
  }
}
