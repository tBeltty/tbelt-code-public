/** An answer "for the session" covers the server and the account behind a configured name, not the name. */

import { expect, it, onTestFinished, vi } from 'vitest'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import { credentialRef } from '@deepseek-ai/dsh-credentials'
import McpResources from '@deepseek-ai/dsh-mcp-resources'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { callSessionGrant } from '@deepseek-ai/dsh-tools/pipeline'
import * as McpClient from '../src/index.ts'
import { serverIdentity } from '../src/server-identity.ts'
import { connectionStatusIn } from '../src/status.ts'
import { TestCredentials } from './credential-fixture.ts'
import { startHttpMcpFixture } from './http-fixture.ts'

const token = credentialRef('MCP_TOKEN')

async function host(): Promise<Context> {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(McpResources)
  await ctx.plugin(TestCredentials)
  const credentials = ctx.credentials as TestCredentials
  credentials.values.set(token, 'first-secret')
  return ctx
}

async function server(): Promise<string> {
  const fixture = await startHttpMcpFixture()
  onTestFinished(fixture.close)
  return fixture.url
}

function connect(ctx: Context, url: string, toolLoading: 'eager' | 'on-demand' = 'eager'): Promise<Fiber> {
  return ctx.plugin(McpClient, McpClient.Config({
    transport: 'streamable-http', serverName: 'crm', url, toolLoading, failOnStartupError: true,
    headers: { Authorization: 'Bearer ${credential:MCP_TOKEN}' }, expandTemplates: true,
  })).await()
}

/** The permission that an answer for the session of one call gives. */
function grant(ctx: Context, name: string, args: Record<string, unknown> = {}, target: object = { host: { id: 'build', identify: () => Promise.resolve('machine') } }): Promise<string | undefined> {
  return callSessionGrant(ctx, { name, arguments: args, definition: ctx.tools.get(name), ...target } as never, 'Confirm')
}

it('identifies a command server by its command, arguments, environment and directory', () => {
  const config = { transport: 'stdio', serverName: 'crm', command: 'node', args: ['crm.js'], env: { A: '1', B: '2' }, cwd: '/srv' } as const
  const identity = (change: Record<string, unknown> = {}) => serverIdentity(McpClient.Config({ ...config, ...change } as never))
  expect(identity({ env: { B: '2', A: '1' }, serverName: 'renamed', toolCallTimeoutMs: 5 })).toBe(identity())
  const changed = [{ command: 'deno' }, { args: ['other.js'] }, { env: { A: '1', B: 'secret' } }, { cwd: '/tmp' }].map(identity)
  expect(new Set([identity(), ...changed]).size).toBe(5)
  expect(changed.join()).not.toContain('secret')
})

it('identifies an HTTP server by its URL, headers and OAuth grant', () => {
  const config = { transport: 'streamable-http', serverName: 'crm', url: 'https://one.invalid/mcp' } as const
  const identity = (change: Record<string, unknown> = {}, grantId?: string) =>
    serverIdentity(McpClient.Config({ ...config, ...change }), grantId)
  const oauth = { oauth: { credentialKey: 'mcp-client/crm' } }
  expect(identity(oauth, 'grant-one')).toBe(identity(oauth, 'grant-one'))
  expect(new Set([
    identity(), identity({ url: 'https://two.invalid/mcp' }), identity({ headers: { 'X-Account': 'two' } }),
    identity(oauth, 'grant-one'), identity(oauth, 'grant-two'),
  ]).size).toBe(5)
})

it.each([
  ['a tool', 'eager', 'mcp__crm__ping', {}],
  ['the on-demand loader', 'on-demand', 'mcp__crm__load_tools', { tools: ['ping'] }],
  ['a resource call', 'eager', 'read_mcp_resource', { server: 'crm', uri: 'crm://one' }],
] as const)('asks again about %s when the same name reaches another server or account', async (_title, loading, name, args) => {
  const ctx = await host()
  const [one, two] = await Promise.all([server(), server()])
  const first = await connect(ctx, one, loading)
  const allowed = await grant(ctx, name, args)
  expect(allowed).toEqual(expect.any(String))
  expect(allowed).not.toContain('first-secret')
  expect(await grant(ctx, name, args, {})).toBeUndefined()

  await first.dispose()
  const same = await connect(ctx, one, loading)
  expect(await grant(ctx, name, args)).toBe(allowed)

  await same.dispose()
  const other = await connect(ctx, two, loading)
  const moved = await grant(ctx, name, args)
  expect(moved).toEqual(expect.any(String))
  expect(moved).not.toBe(allowed)

  const reconnected: PromiseWithResolvers<void> = Promise.withResolvers()
  connectionStatusIn(other)!.onChange((status) => { if (status.state === 'connected') reconnected.resolve() })
  ;(ctx.credentials as TestCredentials).values.set(token, 'second-secret')
  ctx.emit('credentials/reference-updated', token)
  await reconnected.promise
  const signedIn = await grant(ctx, name, args)
  expect(signedIn).toEqual(expect.any(String))
  expect([allowed, moved]).not.toContain(signedIn)
})

it('names no session permission for resources of a server that is not connected', async () => {
  const ctx = await host()
  vi.spyOn(ctx.logger, 'warn').mockImplementation(() => undefined)
  ;(ctx.credentials as TestCredentials).values.clear()
  await ctx.plugin(McpClient, McpClient.Config({
    transport: 'streamable-http', serverName: 'crm', url: 'https://crm.invalid/mcp',
    headers: { Authorization: 'Bearer ${credential:MCP_TOKEN}' }, expandTemplates: true,
  }))
  expect(ctx.tools.get('list_mcp_resources')).toBeDefined()
  expect(await grant(ctx, 'list_mcp_resources', { server: 'crm' })).toBeUndefined()
})
