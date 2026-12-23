/** Failure that the command readers raise for text outside the syntax they support. */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** Raised inside a reader for a construct outside its supported syntax. */
export class UnsupportedSyntax extends HarnessError {
  /** @param language - name of the shell language that was being read. */
  constructor(language: string) {
    super(`${language} syntax outside the supported subset`, 'UNSUPPORTED_SYNTAX')
  }
}
