/** The permission that an answer for the whole session gives to one call. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { createLiveSession, MemorySessionDataService, provideWorkingDirectoryFixture } from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { executeDefinitionFixture } from '@deepseek-ai/dsh-tool-testkit'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import type { PreToolDecision, ToolDefinition, ToolHostId, ToolHostTarget } from '@deepseek-ai/dsh-tools'
import ApprovalService, { type ApprovalOutcome } from '@deepseek-ai/dsh-user-approval'

const contexts: Context[] = []
afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
})

const plain: ToolDefinition = {
  name: 'plain',
  description: 'Accepts any call.',
  parameters: { type: 'object', properties: {} },
  output: { schema: { type: 'string' }, render: () => [] },
  host: 'bound',
  execute: () => Promise.resolve('done'),
}

/** A composition where one listener asks about every call and the user allows each one. */
async function compose(ask: Extract<PreToolDecision, { kind: 'ask' }> = { kind: 'ask', reason: 'Confirm' }, directories = true) {
  const ctx = new Context()
  contexts.push(ctx)
  if (directories) provideWorkingDirectoryFixture(ctx)
  await ctx.plugin(SessionStore)
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(ApprovalService)
  let question = ask
  ctx.on('tools/pre-execute', () => Promise.resolve(question))
  const grants: (string | undefined)[] = []
  ctx.on('approval/request', (request) => {
    grants.push(request.sessionGrant)
    return Promise.resolve<ApprovalOutcome>('allowed-once')
  })
  let count = 0
  /** Run one call and return the session permission that its question named. */
  const grant = async (args: unknown, options: { definition?: ToolDefinition; cwd?: string; host?: ToolHostTarget } = {}) => {
    const { definition = plain, cwd = '/project', host } = options
    count += 1
    const session = await createLiveSession(ctx, { id: brandString<SessionId>(`grant-${count}`), meta: { cwd } })
    session.append('turn/start', { turn: 1 })
    const result = await executeDefinitionFixture(ctx, host === undefined ? definition : { ...definition, resolveHost: () => host }, {
      signal: new AbortController().signal, callId: brandString<ToolCallId>(`grant-${count}`), name: definition.name,
      arguments: args, agent: { id: session.id, session } as Agent,
    })
    expect(result.isError).toBe(false)
    expect(grants).toHaveLength(count)
    return grants.at(-1)
  }
  return { ctx, grant, asks: (next: typeof question) => { question = next } }
}

describe('session permission of a call', () => {
  it('is the same for the same arguments, question and directory, and for nothing else', async () => {
    const { grant, asks } = await compose()
    const first = await grant({ path: 'a' })
    expect(first).toEqual(expect.any(String))
    expect(await grant({ path: 'a' })).toBe(first)
    expect(await grant({ path: 'b' })).not.toBe(first)
    expect(await grant({ path: 'a' }, { cwd: '/other' })).not.toBe(first)
    asks({ kind: 'ask', reason: 'Confirm again' })
    expect(await grant({ path: 'a' })).not.toBe(first)
    asks({ kind: 'ask' })
    const unexplained = await grant({ path: 'a' })
    expect(unexplained).toEqual(expect.any(String))
    expect(unexplained).not.toBe(first)
    expect(await grant({ path: 'b' })).not.toBe(unexplained)
  })

  it('belongs to the execution host of the call and to its directory there', async () => {
    const { grant } = await compose()
    const target = (id: string, cwd?: string): ToolHostTarget => ({
      id: brandString<ToolHostId>(id), ...cwd === undefined ? {} : { cwd }, identify: () => Promise.resolve('machine'),
    })
    const first = await grant({}, { host: target('build', '/srv') })
    expect(first).toEqual(expect.any(String))
    expect(await grant({}, { host: target('build', '/srv'), cwd: '/other' })).toBe(first)
    const others = [
      await grant({}, { host: target('build', '/tmp') }), await grant({}, { host: target('build') }),
      await grant({}, { host: target('test', '/srv') }), await grant({}),
    ]
    expect(new Set([first, ...others]).size).toBe(5)
  })

  it.each([['its arguments', plain], ['its own scope', { ...plain, approvalScope: () => Promise.resolve('scope') }]])(
    'belongs to the machine that the host name reaches when the tool is compared by %s', async (_case, definition) => {
      const { grant } = await compose()
      const id = brandString<ToolHostId>('build')
      const on = (machine: string | undefined) => grant({}, { definition, host: { id, cwd: '/srv', identify: () => Promise.resolve(machine) } })
      const first = await on('one')
      expect(first).toEqual(expect.any(String))
      expect(await on('one')).toBe(first)
      expect(await on('two')).not.toBe(first)
      expect(await on(undefined)).toBeUndefined()
      expect(await grant({}, { definition, host: { id, cwd: '/srv' } })).toBeUndefined()
    })

  it('belongs to the connection of a filesystem on another machine', async () => {
    const { ctx, grant } = await compose()
    const local = await grant({})
    const provider = { connection: 'one' }
    ctx.provide('fs', provider as never)
    const first = await grant({})
    expect(first).toEqual(expect.any(String))
    expect(first).not.toBe(local)
    expect(await grant({})).toBe(first)
    provider.connection = 'two'
    expect(await grant({})).not.toBe(first)
  })

  it('follows the scope that the tool declares', async () => {
    const { grant } = await compose()
    const definition: ToolDefinition = { ...plain, approvalScope: args => Promise.resolve((args as { path: string }).path) }
    const first = await grant({ path: 'a', note: 1 }, { definition })
    expect(await grant({ path: 'a', note: 2 }, { definition })).toBe(first)
    expect(await grant({ path: 'b', note: 1 }, { definition })).not.toBe(first)
  })

  it('is absent when the scope of the call is unknown', async () => {
    const { ctx, grant } = await compose()
    expect(await grant({}, { definition: { ...plain, approvalScope: () => Promise.resolve(undefined) } })).toBeUndefined()
    expect(await grant({}, { definition: { ...plain, approvalScope: () => Promise.reject(new Error('no such file')) } })).toBeUndefined()
    vi.spyOn(ctx.workingDirectory, 'canonical').mockResolvedValueOnce(undefined)
    expect(await grant({})).toBeUndefined()
    const { grant: withoutDirectories } = await compose({ kind: 'ask' }, false)
    expect(await withoutDirectories({})).toBeUndefined()
  })
})

describe('defineTool approvalScope', () => {
  const tool = defineTool({
    name: 'typed',
    description: 'Takes a path.',
    parameters: { path: { type: 'string', required: true, description: 'A path.' } },
    output: { schema: { type: 'string' }, render: () => [] },
    approvalScope: args => Promise.resolve(args.path),
    execute: () => Promise.resolve('done'),
  })

  it('receives validated arguments, and invalid ones have no scope', async () => {
    const { grant } = await compose()
    expect(await grant({ path: 'a' }, { definition: tool })).toBe(JSON.stringify(['Confirm', 'a']))
    await expect(tool.approvalScope!({ path: 1 }, {} as never)).resolves.toBeUndefined()
  })
})
