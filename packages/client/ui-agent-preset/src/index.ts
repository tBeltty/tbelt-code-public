/** Profile preference that offers the built-in Chat preset in the mode picker and Settings. */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-settings'
import z from '@deepseek-ai/schemastery'
import { findStoredChatUse, observeChatUse } from './chat-use.ts'

/** Live preferences for the active profile. */
export interface Config {
  /** Whether Web offers Chat for new tasks. While unset, Chat stays hidden and its first use turns it on. */
  chatEnabled: Volatile<boolean | undefined>
}

/** Chat stays hidden until first use or an explicit choice. */
export const Config = z.object({
  chatEnabled: z.boolean().volatile(),
})

/**
 * Remember Chat use without delaying the Session. Another use can retry a failed write.
 * @param ctx Host context for the settings entry and lifecycle listeners.
 * @param config Active profile preferences.
 */
export function apply(ctx: Context, config: Config): void {
  ctx.inject(['settings'], (scope) => {
    scope.effect(() => scope.settings.configure({ auto: false }, ctx.fiber))
    const entry = ctx.fiber.entry?.options.id
    if (entry === undefined) return
    let saving = false
    const reveal = async (): Promise<void> => {
      if (saving) return
      saving = true
      try {
        // Settings lists an entry only once its plugin finished loading, and stored use can be found before that.
        await ctx.fiber.await()
        if (config.chatEnabled.get() !== undefined) return
        const revision = scope.settings.describe().find(row => row.ns === entry)?.revision
        if (revision === undefined) return
        // The profile write can itself unload this plugin during reconciliation.
        await scope.settings.update(entry, { chatEnabled: true }, revision)
      } catch (error) {
        ctx.logger.warn('Could not save that Chat mode is in use. Turn it on in Settings, under Agent presets.', error)
      } finally { saving = false }
    }
    const onUse = (): void => { void reveal() }
    observeChatUse(scope, onUse)
    if (config.chatEnabled.get() === undefined) findStoredChatUse(scope, onUse)
  })
}
