/**
 * Failure a pre-step policy raises to hand claimed messages back to the person.
 * @module dsh-agent/input-refusal
 */

import { LlmError } from '@deepseek-ai/dsh-llm'

/**
 * Thrown by an `agent/pre-step` listener that refuses to run the claimed input.
 * The turn ends with this failure, and the messages a person wrote leave the
 * queue: the `inbox` projection lists them as `refused` until the person sends
 * another message. Any other failure returns the claimed input to the queue.
 */
export class InputRefusedError extends LlmError {}
