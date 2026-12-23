/** Approval of each explicit system input, shared by capable CUA providers. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { UserQuestionError } from '@deepseek-ai/dsh-user-questions'
import { NativeError } from './native-client.ts'
import { systemInputControlPrompt } from './system-input-locales.ts'
import type { CuaOperation } from './types.ts'

/**
 * Asks before each system input, because the same input acts on whatever the desktop shows at that moment. An answer
 * never grants application access. A refusal holds for the live Session.
 */
export class SystemInputControl {
  private readonly decisions = new WeakMap<Agent, 'refused' | 'asking'>()
  /** Keys whose press the user approved and whose release has not been requested. */
  private readonly pressed = new WeakMap<Agent, Set<string>>()

  constructor(
    private readonly ctx: Context,
    private readonly requireApproval: boolean,
    private readonly approvalTimeoutMs?: number,
  ) {}

  /**
   * Select the per-call route and any approval required before dispatch.
   * @param agent Agent owning the live Session.
   * @param request Operation, which can request system input explicitly.
   * @returns Native pointer mode and an optional preparation that must succeed before input.
   */
  resolve(agent: Agent, request: CuaOperation): { useSystemInput: boolean; prepare?: (signal: AbortSignal) => Promise<void> } {
    if (!('useSystemInput' in request.params) || request.params.useSystemInput !== true) return { useSystemInput: false }
    if (agent.session.header.origin === 'subagent') {
      throw new NativeError('SYSTEM_INPUT_UNAVAILABLE', 'Delegated tasks cannot control the system keyboard or mouse. Use a window-directed action or report the required system input to the main task.')
    }
    if (!this.requireApproval) return { useSystemInput: true }
    if (request.method !== 'sendKeyEvent') return { useSystemInput: true, prepare: signal => this.approve(agent, signal) }
    const { appHandle, key, direction } = request.params
    const pressed = this.pressed.get(agent) ?? new Set()
    this.pressed.set(agent, pressed)
    const name = JSON.stringify([appHandle, key])
    // A question here would leave the approved key held while the user answers.
    if (direction === 'up' && pressed.delete(name)) return { useSystemInput: true }
    return { useSystemInput: true, prepare: async (signal) => {
      await this.approve(agent, signal)
      if (direction === 'down') pressed.add(name)
    } }
  }

  private async approve(agent: Agent, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    const decision = this.decisions.get(agent)
    if (decision === 'asking') throw new NativeError('SYSTEM_INPUT_PENDING', 'Wait for the outstanding system input request')
    let granted = false
    if (decision === undefined) {
      const questions = this.ctx.get('userQuestions')
      if (!questions) throw new NativeError('SYSTEM_INPUT_APPROVAL_UNAVAILABLE', 'No human answerer is available for system input')
      const id = 'cua-system-input'
      const display = systemInputControlPrompt
      const approve = display.approve.en
      const reject = 'Deny'
      const timeoutMs = this.approvalTimeoutMs
      this.decisions.set(agent, 'asking')
      try {
        const result = await questions.ask({ agent, signal,
          ...(timeoutMs === undefined ? {} : { timeoutMs }),
          questions: [{
            id, question: display.question.en, detail: display.detail.en, options: [{ label: approve }, { label: reject }],
            intent: { kind: 'approval', approve, reject, display },
          }] })
        signal.throwIfAborted()
        const [answer] = result.answers
        granted = result.answers.length === 1 && answer?.id === id && !answer.custom?.trim()
          && answer.selected.length === 1 && answer.selected[0] === approve
        if (granted) this.decisions.delete(agent)
        else this.decisions.set(agent, 'refused')
      } catch (error) {
        this.decisions.delete(agent)
        if (error instanceof UserQuestionError && error.code === 'ASK_CANCELLED') {
          throw new NativeError('SYSTEM_INPUT_APPROVAL_CANCELLED', 'The system input request was dismissed. Continue without system input unless the user asks to reconsider', { cause: error })
        }
        if (error instanceof UserQuestionError && error.code === 'ASK_TIMED_OUT') {
          throw new NativeError('SYSTEM_INPUT_APPROVAL_TIMED_OUT', 'The system input approval request timed out without a user response. No input was sent. Continue with non-system actions or an alternative approach, and do not re-request system input unless the user asks.', { cause: error })
        }
        throw error
      }
    }
    if (!granted) throw new NativeError('SYSTEM_INPUT_DENIED', 'The user declined system input for this session. No input was sent. Use non-system actions.')
  }
}
