/** A profile written for release 0.3.0-rc.4.20261229 boots in the shipped Web composition without an edit. */
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FiberState, type Context } from '@deepseek-ai/cordis'
import type { ProfileContext } from '@deepseek-ai/dsh-app-boot'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { GenerateOptions, LlmResolvedModelInfo, StreamChunk } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-session-title-llm'
import { ToolStep } from '@deepseek-ai/dsh-tools/pipeline'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { textResponse } from '../../../packages/core/agent-loop/tests/mock-adapter.ts'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const installAnchor = join(root, 'apps/cli/package.json')
const builtBin = join(root, 'apps/cli/lib/bin.js')
/** Set by the lane that owns the build, where missing artifacts are a failure. */
const requireBuiltArtifacts = process.env.DSH_REQUIRE_BUILT_CLI_SMOKE === '1'
/** The files that release's `initProfile` wrote, with the settings this version retired in the patch layer. */
const RELEASED_PROFILE = fileURLToPath(new URL('./fixtures/profile-0.3.0-rc.4.20261229', import.meta.url))
const PROFILE_FILES = ['package.json', 'cordis.patch.yml', 'pnpm-workspace.yaml'] as const

/** Rows whose configuration holds a retired setting. */
const CONFIGURED_ROWS = [
  'compaction-basic', 'session-title-llm', 'ptc-runtime', 'timeline-experimental', 'forge-panel',
  'ui-sidebar-documentpreview', 'preset-release-ptc',
]

class ReleaseModel extends LlmAdapter {
  readonly requests: GenerateOptions[] = []

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 131_072 } })
  }

  async * stream(request: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(request)
    yield* textResponse(request.purpose === 'session-title' ? 'Released title' : 'Answered.')
  }
}

describe.skipIf(!requireBuiltArtifacts && !existsSync(builtBin))('profile of the previous release', { retry: 0 }, () => {
  let ctx: Context | undefined
  let temporary: string | undefined
  let directory: string
  let workspace: string
  const model = new ReleaseModel()
  const warnings: string[] = []
  const skippedPatches: string[] = []
  let originalEnvironment: Record<string, string | undefined> = {}

  beforeAll(async () => {
    if (!existsSync(builtBin)) throw new Error(`missing built CLI ${builtBin}; run pnpm run build:artifacts`)
    temporary = await mkdtemp(join(tmpdir(), 'dsh-previous-release-'))
    workspace = join(temporary, 'workspace')
    await mkdir(workspace)
    const home = join(temporary, 'home')
    const values = {
      DSH_HOME: home, DSH_AGENTS_HOME: join(temporary, 'agents'), DSH_BUNDLED_SKILL_DIR: join(temporary, 'skills'),
      DSH_TELEMETRY_DISABLED: '1', TMUX: '', TMUX_PANE: '',
    }
    originalEnvironment = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]))
    Object.assign(process.env, values)
    const require = createRequire(import.meta.url)
    const app = require(join(root, 'packages/boot/app-boot/lib/index.js')) as typeof import('@deepseek-ai/dsh-app-boot')
    const cmdline = require(join(root, 'packages/boot/cmdline/lib/index.js')) as typeof import('@deepseek-ai/dsh-cmdline')
    directory = join(home, 'profiles', 'web')
    await cp(RELEASED_PROFILE, directory, { recursive: true })
    await writeFile(join(directory, 'cordis.yml'), '[]\n')
    const profile = app.loadProfile('release-test', 'web', installAnchor, home)
    const profileContext: ProfileContext = {
      name: 'web', dir: directory, patchPath: profile.patchPath, installAnchor, cwd: workspace, home,
      startedBundles: profile.layers.map(layer => layer.packageName), overlayPaths: [], telemetryDisabledEnv: '1',
    }
    const resolution = await app.createRuntimeResolution({ installAnchor, home, profile })
    const patches = app.readProfilePatches('release-test', profileContext)
    app.composeEntries([patches], message => void skippedPatches.push(message))
    const listeners = new Set<() => void>()
    let ready = false
    ctx = await app.boot('release-test', join(directory, 'cordis.yml'), patches, async (owner) => {
      owner.logger.exporter({
        export: (message) => { if (message.type === 'warn') warnings.push(message.args.map(String).join(' ')) },
      })
      owner.provide('profileContext', profileContext)
      owner.provide('appReady', { onReady: (listener) => {
        if (ready) { listener(); return () => {} }
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      } })
      await owner.plugin(app.PluginPackages, { resolution })
      cmdline.provideCmdline(owner, { args: ['--no-open', '--port', '0'], exit: (code) => { throw new Error(`Web command exited ${String(code)}`) } })
    })
    ready = true
    for (const listener of listeners) listener()
    listeners.clear()
    ctx.llm.registerAdapter(['release-test'], model)
  }, 120_000)

  afterAll(async () => {
    try {
      await ctx?.fiber.dispose()
    } finally {
      for (const [key, value] of Object.entries(originalEnvironment)) {
        if (value === undefined) Reflect.deleteProperty(process.env, key)
        else process.env[key] = value
      }
      if (temporary !== undefined) await rm(temporary, { recursive: true, force: true })
    }
  }, 120_000)

  const booted = (): Context => {
    if (ctx === undefined) throw new Error('the profile did not boot')
    return ctx
  }

  it('activates every row that holds a retired setting', () => {
    const entries = new Map([...booted().loader.entries()].map(entry => [entry.options.id, entry]))
    expect(CONFIGURED_ROWS.map(id => [id, entries.get(id)?.fiber?.state])).toEqual(
      CONFIGURED_ROWS.map(id => [id, FiberState.ACTIVE]),
    )
  })

  it('names each retired setting in the log', () => {
    expect(warnings).toEqual(expect.arrayContaining([
      expect.stringContaining('compactionRetries no longer has an effect'),
      expect.stringContaining('retainRatio and retainTokens have no effect without retainTail'),
      expect.stringContaining('titles use release-test/titles until that row selects a model'),
      expect.stringContaining('executionMode: vm-script, scriptPersistence: true no longer has an effect'),
      expect.stringContaining('reportReasoningEffort moved to config.reasoningEffort'),
      expect.stringContaining('worktreePrefix is no longer read'),
    ]))
    expect(skippedPatches).toContainEqual(expect.stringContaining('optional-session-query-sqlite'))
  })

  it('runs a preset that selects its tools with the deprecated package and titles with the old route', async () => {
    const context = booted()
    const handle = await context.agents.create({
      sessionId: brandString<SessionId>(`release-${randomUUID()}`), meta: { cwd: workspace, agentPreset: 'release-ptc' },
      agentOptions: { provider: 'release-test', model: 'conversation' },
      setup: scoped => context.agentPresets.mount(scoped, 'release-ptc').then(() => undefined),
    })
    try {
      const { agent } = handle
      const assembly = await context.systemPrompt.assemble({ scope: agent, agent, toolStep: ToolStep.capture(context.tools, agent) })
      expect(assembly.tools.map(tool => tool.name)).toEqual(['run_code'])
      expect(warnings).toContainEqual(expect.stringContaining('@deepseek-ai/dsh-agent-tool-presentation is deprecated'))

      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Name this work.' }], source: { kind: 'user' } }))
      await agent.whenIdle()
      await vi.waitFor(() => {
        expect(model.requests.find(request => request.purpose === 'session-title')).toMatchObject({
          provider: 'release-test', model: 'titles',
        })
      }, { timeout: 30_000, interval: 50 })
      expect(model.requests.find(request => request.purpose === undefined)).toMatchObject({ model: 'conversation' })
    } finally {
      await handle.dispose()
    }
  }, 60_000)

  it('leaves the profile files as the person wrote them', async () => {
    for (const file of PROFILE_FILES) {
      expect(await readFile(join(directory, file), 'utf8'), file).toBe(await readFile(join(RELEASED_PROFILE, file), 'utf8'))
    }
  })
})
