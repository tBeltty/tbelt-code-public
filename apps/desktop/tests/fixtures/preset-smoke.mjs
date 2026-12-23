/** Host side of the packaged preset check: reports every agent preset and saves or reopens one Session per preset. */

import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { inspect } from 'node:util'

/** Loader row that declares one agent preset. */
const PRESET_ROW = '@deepseek-ai/dsh-agent-preset'
/** Loader row that declares one agent preset per Markdown file of its directories. */
const PRESET_FILES_ROW = '@deepseek-ai/dsh-agent-preset/markdown'

/**
 * Ids of the presets the running composition ships, read from its own rows, so a new preset needs no edit here.
 * Agent files in the user's home directory are not shipped and are left out.
 */
async function shippedPresets(ctx) {
  const ids = []
  // The composition joins its home path with `/` on every platform, so both sides are resolved before comparing.
  const own = resolve(process.env.HOME ?? homedir(), '.dsh', 'presets')
  for (const entry of ctx.loader.entries()) {
    if (entry.disabled) continue
    if (entry.options.name === PRESET_ROW) ids.push(entry.options.config.id)
    if (entry.options.name !== PRESET_FILES_ROW) continue
    if (entry.fiber === undefined) throw new Error(`desktop runtime: preset row ${entry.id} did not load`)
    for (const dir of entry.fiber.effectiveConfig.dirs) {
      if (resolve(dir) === own) continue
      const files = (await readdir(dir, { withFileTypes: true })).filter(file => file.isFile() && file.name.endsWith('.md'))
      ids.push(...files.map(file => file.name.slice(0, -'.md'.length)))
    }
  }
  return ids
}

/** Read the roster after every row has settled, with the load failure of each unusable preset. */
async function roster(ctx) {
  await ctx.loader.await()
  return { shipped: await shippedPresets(ctx), presets: await ctx.agentPresets.list() }
}

/** Create a Session under each preset, record one finished turn and store it. */
async function save(ctx, presets, cwd) {
  const saved = []
  for (const preset of presets) {
    const { sessionId } = await ctx.sessionController.create({ cwd, agentPreset: preset })
    const { session } = ctx.agents.get(sessionId)
    session.append('agent-preset/selected', { agentPreset: preset })
    session.append('turn/start', { turn: 1 })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
    if (!await ctx.sessions.flush(session)) throw new Error(`desktop runtime: no backend stored the ${preset} Session`)
    saved.push({ preset, sessionId })
  }
  return saved
}

/** Reopen stored Sessions as the sidebar does and report the preset each Agent runs. */
async function reopen(ctx, saved) {
  await ctx.loader.await()
  const reopened = []
  for (const { preset, sessionId } of saved) {
    if (ctx.agents.get(sessionId) !== undefined) throw new Error(`desktop runtime: ${sessionId} was already open`)
    const result = await ctx.sessionController.resolveAgent(sessionId)
    reopened.push('error' in result
      ? { preset, error: result.error.message }
      : { preset, composed: ctx.agentPresets.composedPreset(result.agent.ctx) })
  }
  return reopened
}

/**
 * Register the check's HTTP routes, which answer JSON or a 500 with the inspected error.
 * @param ctx Host context with `webServer`, `loader`, `agents`, `agentPresets`, `sessions` and `sessionController`.
 * @param cwd Directory the saved Sessions own.
 */
export function registerPresetSmoke(ctx, cwd) {
  const operations = {
    roster: () => roster(ctx),
    save: presets => save(ctx, presets, cwd),
    reopen: saved => reopen(ctx, saved),
  }
  for (const [name, operation] of Object.entries(operations)) {
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: `/desktop-smoke-presets/${name}`,
      async handler(request, response) {
        try {
          const input = new URL(request.url, 'http://localhost').searchParams.get('input')
          response.end(JSON.stringify(await operation(JSON.parse(input))))
        } catch (error) {
          response.statusCode = 500
          response.end(inspect(error, { depth: 5 }))
        }
      } }))
  }
}
