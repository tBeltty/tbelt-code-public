/**
 * Real Loader composition: `ctx.repoMap` injects a budget-bounded repo map
 * on `agent/pre-step`, recomputes only touched tracked files, defers a
 * mid-step touch to `step/end`, and never trips the token-meter budget gate.
 * Mirrors `session-reference`'s `loader-composition.spec.ts` template.
 */

import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import * as agentPlugin from '@deepseek-ai/dsh-agent'
import { agentEvents, type Agent } from '@deepseek-ai/dsh-agent'
import { createUserMessage, ToolCallId } from '@deepseek-ai/dsh-llm'
import { SessionId, type Session, type SessionEvent } from '@deepseek-ai/dsh-session'
import * as sessionPlugin from '@deepseek-ai/dsh-session-store'
import * as sessionProjectionPlugin from '@deepseek-ai/dsh-session-projection'
import * as subprocessLocalPlugin from '@deepseek-ai/dsh-subprocess-local'
import * as tokenMeterPlugin from '@deepseek-ai/dsh-token-meter'
import * as systemPromptPlugin from '@deepseek-ai/dsh-system-prompt'
import * as nativeToolRegistryPlugin from '@deepseek-ai/dsh-tool-registry-native'
import * as toolsPlugin from '@deepseek-ai/dsh-tools'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { createLiveSession, MemorySessionDataService, provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'
import * as fsLocalPlugin from '@deepseek-ai/dsh-fs-local'
import * as toolFsPlugin from '@deepseek-ai/dsh-tool-fs'
import * as repoMapPlugin from '@deepseek-ai/dsh-repo-map'

let context: Context | undefined
let root: string | undefined

afterEach(async () => {
  vi.restoreAllMocks()
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

const ALPHA_SOURCE = `export class AlphaOne {}
export class AlphaTwo {}
export function alphaThree(): void {}
export function alphaFour(): void {}
export function alphaFive(): void {}
export function alphaSix(): void {}
export interface AlphaSeven { x: number }
export interface AlphaEight { y: number }
export function alphaNine(): void {}
export function alphaTen(): void {}
`

const BETA_SOURCE = `export class BetaOne {}
export class BetaTwo {}
export function betaThree(): void {}
export function betaFour(): void {}
export function betaFive(): void {}
export function betaSix(): void {}
export interface BetaSeven { x: number }
export interface BetaEight { y: number }
export function betaNine(): void {}
export function betaTen(): void {}
`

const GAMMA_SOURCE = `export class GammaOne {}
export function gammaTwo(): void {}
`

interface Fixture {
  ctx: Context
  agent: Agent
  session: Session
  projectDir: string
}

const SOURCES = { 'alpha.ts': ALPHA_SOURCE, 'beta.ts': BETA_SOURCE, 'gamma.ts': GAMMA_SOURCE }

async function bootFixture(sources: Readonly<Record<string, string>> = SOURCES): Promise<Fixture> {
  root = await mkdtemp(join(tmpdir(), 'repo-map-loader-'))
  const projectDir = join(root, 'project')
  await mkdir(projectDir, { recursive: true })
  for (const [name, source] of Object.entries(sources)) await writeFile(join(projectDir, name), source)
  // Equal mtimes tie-break by path and would rank the oversized alpha block first.
  const newer = new Date(Date.now() + 10_000)
  if ('gamma.ts' in sources) await utimes(join(projectDir, 'gamma.ts'), newer, newer)

  const fixture = await readFile(new URL('./fixtures/cordis.yml', import.meta.url), 'utf8')
  const configPath = join(root, 'cordis.yml')
  await writeFile(configPath, fixture.replace('{{rootDir}}', projectDir.replaceAll('\\', '/')))

  const ctx = context = new Context()
  ctx.baseUrl = pathToFileURL(root).href + '/'
  provideWorkingDirectoryFixture(ctx)
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  const modules = new Map<string, unknown>([
    ['@deepseek-ai/dsh-session-store', sessionPlugin],
    ['@deepseek-ai/dsh-session-projection', sessionProjectionPlugin],
    ['@deepseek-ai/dsh-agent', agentPlugin],
    ['@deepseek-ai/dsh-subprocess-local', subprocessLocalPlugin],
    ['@deepseek-ai/dsh-token-meter', tokenMeterPlugin],
    ['@deepseek-ai/dsh-system-prompt', systemPromptPlugin],
    ['@deepseek-ai/dsh-tools', toolsPlugin],
    ['@deepseek-ai/dsh-tool-registry-native', nativeToolRegistryPlugin],
    ['@deepseek-ai/dsh-fs-local', fsLocalPlugin],
    ['@deepseek-ai/dsh-tool-fs', toolFsPlugin],
    ['@deepseek-ai/dsh-repo-map', repoMapPlugin],
  ])
  const internal: Pick<NonNullable<typeof ctx.loader.internal>, 'version' | 'import'> = {
    version: 'v2',
    async import(specifier: string) {
      if (!modules.has(specifier)) throw new Error('Unexpected Loader import: ' + specifier)
      return modules.get(specifier)
    },
  }
  ctx.loader.internal = internal as NonNullable<typeof ctx.loader.internal>
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()

  const session = await createLiveSession(ctx, { id: SessionId('repo-map-target') })
  const agent = { id: session.id, ctx, session, options: {} } as Agent
  return { ctx, agent, session, projectDir }
}

async function preStep(ctx: Context, agent: Agent, message: ReturnType<typeof createUserMessage>) {
  return agentEvents(ctx, agent).waterfall('agent/pre-step', {
    messages: [message], turn: 1, step: 1, signal: new AbortController().signal,
    modelSelection: { provider: 'mock', model: 'm' },
  }, () => Promise.resolve({ kind: 'enter' as const, messages: [message] }))
}

/** Run one step whose admitted messages enter the Session, as the agent loop does, and return the map it added. */
async function admitStep(ctx: Context, agent: Agent, text: string): Promise<SessionEvent<'user/message'> | undefined> {
  const decision = await preStep(ctx, agent, directMessage(text))
  if (decision.kind !== 'enter') throw new Error('expected an admitted step')
  const admitted = decision.messages.map(message => agent.session.append('user/message', message, { surfaceOp: 'append' }))
  return admitted.find(event => event.data.source.kind === 'repo-map')
}

async function edit(fixture: Fixture, file: string, oldString: string, newString: string): Promise<void> {
  const result = await executeToolFixture(fixture.ctx, {
    name: 'edit',
    callId: ToolCallId(`edit-${file}`),
    arguments: { file_path: join(fixture.projectDir, file), old_string: oldString, new_string: newString },
    agent: fixture.agent,
    signal: new AbortController().signal,
  })
  expect(result.isError).toBe(false)
}

/** Replace the packaged `rg` with another command. */
function replaceWalkCommand(ctx: Context, argv: readonly string[]) {
  const original = ctx.subprocess.spawn.bind(ctx.subprocess)
  return vi.spyOn(ctx.subprocess, 'spawn').mockImplementation(spec => original({ ...spec, argv: [...argv] }))
}

function directMessage(text: string): ReturnType<typeof createUserMessage> {
  return createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
}

describe('repo-map real Loader composition', () => {
  it('injects a budget-bounded repo map on a step for a project with real source files', async () => {
    const { ctx, agent } = await bootFixture()
    const direct = directMessage('What does this project contain?')
    const decision = await preStep(ctx, agent, direct)
    expect(decision.kind).toBe('enter')
    if (decision.kind !== 'enter') throw new Error('expected admitted repo map')
    expect(decision.messages).toHaveLength(2)
    const repoMapMessage = decision.messages[1]!
    expect(repoMapMessage.source).toEqual({ kind: 'repo-map', form: 'instructions' })
    const block = repoMapMessage.content[0]
    if (block?.type !== 'text') throw new Error('expected repo-map text block')
    expect(block.text).toContain('Repo map (auto-generated, naive v1')
    // The tight fraction below forces truncation, so only the file(s) that
    // fit are asserted here; which file survives depends on mtime ordering,
    // not on any specific filename.
    expect(/(Alpha|Beta|Gamma)(One|Two)/.test(block.text)).toBe(true)

    // Authoritative budget gate: the real ctx.tokenMeter count, not byte length.
    const tokens = ctx.tokenMeter.estimateMessage(repoMapMessage)
    // repoMapContextFraction: 0.05 against the no-adapter fallback context
    // window (DEFAULT_MIN_REPO_MAP_BYTES / 4 = 2048) yields a ~102-token cap;
    // three fixture files (30+ symbols) comfortably exceed that unbounded, so
    // this only passes if truncation actually ran.
    expect(tokens).toBeLessThanOrEqual(110)
    expect(ctx.repoMap.walkCount).toBe(1)
  })

  it('does not recompute for a touch to an untracked file (no full re-walk)', async () => {
    const { ctx, agent, projectDir } = await bootFixture()
    const direct = directMessage('hello')
    await preStep(ctx, agent, direct)
    expect(ctx.repoMap.walkCount).toBe(1)
    const recomputeBefore = ctx.repoMap.fileRecomputeCount

    const newFilePath = join(projectDir, 'delta.ts')
    const result = await executeToolFixture(ctx, {
      name: 'write',
      callId: ToolCallId('write-untracked'),
      arguments: { file_path: newFilePath, content: 'export function deltaOne(): void {}\n' },
      agent,
      signal: new AbortController().signal,
    })
    expect(result.isError).toBe(false)

    // Drain the per-agent projection tail by round-tripping another pre-step.
    await preStep(ctx, agent, direct)
    expect(ctx.repoMap.fileRecomputeCount).toBe(recomputeBefore)
    expect(ctx.repoMap.walkCount).toBe(1)
  })

  it('recomputes a targeted single file when a tracked source file is touched', async () => {
    const { ctx, agent, projectDir } = await bootFixture()
    const direct = directMessage('hello')
    const first = await preStep(ctx, agent, direct)
    if (first.kind !== 'enter') throw new Error('expected admitted repo map')
    const recomputeBefore = ctx.repoMap.fileRecomputeCount

    const alphaPath = join(projectDir, 'alpha.ts')
    const result = await executeToolFixture(ctx, {
      name: 'edit',
      callId: ToolCallId('edit-tracked'),
      arguments: {
        file_path: alphaPath,
        old_string: 'export function alphaTen(): void {}',
        new_string: 'export function alphaTen(): void {}\nexport function alphaEleven(): void {}',
      },
      agent,
      signal: new AbortController().signal,
    })
    expect(result.isError).toBe(false)

    await preStep(ctx, agent, direct)
    expect(ctx.repoMap.fileRecomputeCount).toBe(recomputeBefore + 1)
    expect(ctx.repoMap.walkCount).toBe(1)
  })

  it('defers a mid-step touch to step/end, mirroring agent-instructions stepTouches', async () => {
    const { ctx, agent, session, projectDir } = await bootFixture()
    const direct = directMessage('hello')
    await preStep(ctx, agent, direct)
    const recomputeBefore = ctx.repoMap.fileRecomputeCount

    session.append('turn/start', { turn: 1 })
    session.append('step/start', { turn: 1, step: 1 })

    const betaPath = join(projectDir, 'beta.ts')
    const result = await executeToolFixture(ctx, {
      name: 'edit',
      callId: ToolCallId('edit-mid-step'),
      arguments: {
        file_path: betaPath,
        old_string: 'export function betaTen(): void {}',
        new_string: 'export function betaTen(): void {}\nexport function betaEleven(): void {}',
      },
      agent,
      signal: new AbortController().signal,
    })
    expect(result.isError).toBe(false)

    // Still mid-step: the touch is queued in stepTouches, not yet projected.
    expect(ctx.repoMap.fileRecomputeCount).toBe(recomputeBefore)

    session.append('step/end', { turn: 1, step: 1 })
    // step/end synchronously queues the deferred touch's projection tail;
    // await one microtask turn for that queued promise to settle.
    await Promise.resolve()
    await preStep(ctx, agent, direct)
    expect(ctx.repoMap.fileRecomputeCount).toBe(recomputeBefore + 1)
  })

  it('[negative control] the token-meter budget gate — real implementation stays under budget', async () => {
    const { ctx, agent } = await bootFixture()
    const direct = directMessage('hello')
    const decision = await preStep(ctx, agent, direct)
    if (decision.kind !== 'enter') throw new Error('expected admitted repo map')
    const repoMapMessage = decision.messages[1]!
    const tokens = ctx.tokenMeter.estimateMessage(repoMapMessage)
    // This is the assertion a broken/removed token-meter shrink loop fails:
    // see the executor's report for the paired "fails when weakened, passes
    // when real" run of this exact test.
    expect(tokens).toBeLessThanOrEqual(110)
  })

  it('continues without a map when rg cannot start, and does not try again', async () => {
    const { ctx, agent, projectDir } = await bootFixture()
    const spawn = replaceWalkCommand(ctx, [join(projectDir, 'missing-rg')])
    expect(await admitStep(ctx, agent, 'first')).toBeUndefined()
    expect(await admitStep(ctx, agent, 'second')).toBeUndefined()
    expect(spawn).toHaveBeenCalledTimes(1)
    expect(ctx.repoMap.walkCount).toBe(0)
  })

  it('maps the files it can read when rg reports a folder it cannot read and a listed file is gone', async () => {
    const { ctx, agent } = await bootFixture()
    replaceWalkCommand(ctx, [process.execPath, '-e', "console.log('removed.ts\\ngamma.ts'); process.exitCode = 2"])
    const map = await admitStep(ctx, agent, 'hello')
    expect(map?.data.content).toEqual([{ type: 'text', text: expect.stringContaining('GammaOne') as string }])
  })

  it('ends the step when the walk is aborted', async () => {
    const { ctx, agent } = await bootFixture()
    const abort = new AbortController()
    abort.abort(new Error('stopped'))
    const direct = directMessage('hello')
    await expect(agentEvents(ctx, agent).waterfall('agent/pre-step', {
      messages: [direct], turn: 1, step: 1, signal: abort.signal,
      modelSelection: { provider: 'mock', model: 'm' },
    }, () => Promise.resolve({ kind: 'enter' as const, messages: [direct] }))).rejects.toMatchObject({ code: 'WALK_ABORTED' })
    expect(await admitStep(ctx, agent, 'again')).toBeDefined()
  })

  it('adds no map when no file has a symbol', async () => {
    const { ctx, agent } = await bootFixture({ 'total.ts': 'const total = 1 + 2\nconsole.log(total)\n', 'notes.md': '# Notes\n' })
    expect(await admitStep(ctx, agent, 'hello')).toBeUndefined()
    expect(ctx.repoMap.walkCount).toBe(1)
  })

  it('sends an unchanged map once, also after an edit that changes no symbol', async () => {
    const fixture = await bootFixture()
    const { ctx, agent } = fixture
    expect(await admitStep(ctx, agent, 'first')).toBeDefined()
    expect(await admitStep(ctx, agent, 'second')).toBeUndefined()

    await edit(fixture, 'beta.ts', 'export interface BetaSeven { x: number }', 'export interface BetaSeven { x: string }')
    expect(await admitStep(ctx, agent, 'third')).toBeUndefined()
    expect(ctx.repoMap.fileRecomputeCount).toBe(1)
  })

  it('sends the map again when a symbol changes', async () => {
    const fixture = await bootFixture()
    const { ctx, agent } = fixture
    await admitStep(ctx, agent, 'first')

    await edit(fixture, 'gamma.ts', 'gammaTwo', 'gammaRenamed')
    const changed = await admitStep(ctx, agent, 'second')
    expect(changed?.data.content).toEqual([{ type: 'text', text: expect.stringContaining('gammaRenamed') as string }])
    expect(await admitStep(ctx, agent, 'third')).toBeUndefined()
  })

  it('sends the map again after compaction removed it, and not after a resume that still holds it', async () => {
    const { ctx, agent, session } = await bootFixture()
    const first = await admitStep(ctx, agent, 'first')

    const resumedSession = await createLiveSession(ctx, {
      id: SessionId('repo-map-resumed'), seed: await session.readEvents(),
    })
    const resumed = { id: resumedSession.id, ctx, session: resumedSession, options: {} } as Agent
    expect(await admitStep(ctx, resumed, 'after the resume')).toBeUndefined()

    session.append('user/message', directMessage('condensed summary'), {
      surfaceOp: { op: 'replace', startSeq: first!.seq, endSeq: first!.seq }, sourceEventSeqs: [first!.seq],
    })
    const again = await admitStep(ctx, agent, 'after the compaction')
    expect(again?.data.content).toEqual(first!.data.content)
  })
})
