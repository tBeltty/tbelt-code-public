/** Recognize use of the built-in Chat preset: by a live Agent, by a saved default, and by stored Sessions. */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, ModelSelectionProjectionState, TurnBoundaryProjection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-data'
import type {} from '@deepseek-ai/dsh-session-persistence'
import type {} from '@deepseek-ai/dsh-session-projection-cache'

const CHAT_PRESET = 'chat'

/**
 * Observe built-in Chat creation and selection, and the first use of imported history.
 * @param ctx Scope that owns the listeners.
 * @param onUse Called when Chat should be offered unless the user has already chosen.
 */
export function observeChatUse(ctx: Context, onUse: () => void): void {
  ctx.inject(['agents', 'agentPresets'], (scope) => {
    const isChat = (agent: Agent): boolean => {
      const preset = scope.agentPresets.remoteLabel(agent)
      return preset?.id === CHAT_PRESET && preset.name === undefined
    }
    const looksImported = ({ session }: Agent): boolean => {
      // FIXME: A turn blocked before its first request looks imported. A projection of
      // DeepSeek export markers could distinguish those Sessions without scanning history.
      return scope.agentPresets.presetForSession(session) === null
        && scope.agents.turnBoundaryOf(session).lastTurn > 0
        && session.requestHeader() === undefined
    }
    scope.on('agent/created', ({ agent, source }) => {
      if (isChat(agent) || (source === 'resume' && looksImported(agent))) onUse()
    })
    scope.on('agent-preset/selected', (sessionId, id) => {
      if (id !== CHAT_PRESET) return
      const agent = scope.agents.get(sessionId)
      if (agent !== undefined && isChat(agent)) onUse()
    })
  })
}

/** States that show under which preset a Session ran, and whether its history was imported. */
const USE_STATES = ['agentPreset', 'modelSelection', 'turnBoundary'] as const

/**
 * Decide whether a stored Session counts as Chat use.
 * @param states Session states by key, from the projection cache or from the log.
 * @returns undefined while a state the decision needs is missing.
 */
function usesChat(states: Readonly<Record<string, unknown>>): boolean | undefined {
  const preset = states.agentPreset as string | null | undefined
  if (typeof preset === 'string') return preset === CHAT_PRESET
  const model = states.modelSelection as ModelSelectionProjectionState | undefined
  const turns = states.turnBoundary as TurnBoundaryProjection | undefined
  if (preset === undefined || model === undefined || turns === undefined) return undefined
  // Imported history has turns, no recorded preset, and no model request.
  return turns.lastTurn > 0 && model.lastUsed === null
}

/**
 * Check once whether the profile already uses Chat: as its saved default, in a stored Session recorded under Chat,
 * or as imported history. Cached projections answer for most Sessions. The log is read, one Session at a time, only
 * where the cache does not answer and the header does not name Chat; its projections are then cached, so the next
 * start does not read it again. Reading does not migrate the stored log.
 * @param ctx Scope that owns the check; disposal cancels it.
 * @param onUse Called at most once, when Chat is already in use.
 */
export function findStoredChatUse(ctx: Context, onUse: () => void): void {
  // The agent loop registers the model projection before it provides its service.
  ctx.inject(['agentLoop', 'agentPresets', 'sessionData', 'sessionPersistence', 'sessionProjectionCache'], (scope) => {
    const cancellation = new AbortController()
    const { signal } = cancellation
    scope.effect(() => () => { cancellation.abort() })
    const warn = (error: unknown): void => {
      if (signal.aborted) return
      scope.logger.warn('Could not check whether stored Sessions use Chat mode. The next start checks again.', error)
    }
    const readUse = async (id: SessionId): Promise<boolean> => {
      const data = await scope.sessionData.open(id, { mode: 'read', signal })
      signal.throwIfAborted()
      await scope.sessionProjectionCache.checkpointStored(data)
      return usesChat(data.getStates(USE_STATES).states) === true
    }
    const search = async (): Promise<boolean> => {
      if (scope.agentPresets.defaultId === CHAT_PRESET) return true
      const stored = await scope.sessionPersistence.list({ signal })
      if (signal.aborted) return false
      const unread: SessionId[] = []
      for (const { header } of stored) {
        const cached = scope.sessionData.getStatesFromCache(header, USE_STATES, { acceptLowerFormatVersion: true })
        const answer = usesChat(cached?.states ?? {})
        if (answer === true || (cached?.states.agentPreset === undefined && header.agentPreset === CHAT_PRESET)) return true
        // A delegated Session follows its parent, which is stored too.
        if (answer === undefined && header.origin !== 'subagent') unread.push(header.id)
      }
      let failure: { readonly error: unknown } | undefined
      for (const id of unread) {
        try {
          if (await readUse(id)) return true
        } catch (error) {
          // One damaged log leaves the other Sessions to check.
          failure ??= { error }
        }
        signal.throwIfAborted()
      }
      if (failure !== undefined) warn(failure.error)
      return false
    }
    void search().then((found) => { if (found) onUse() }, warn)
  })
}
