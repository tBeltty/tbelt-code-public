/**
 * Three shared tools adapt model arguments to scoped resource operations.
 *
 * @module @deepseek-ai/dsh-mcp-resources
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool, ToolArgsError, type ToolExecution } from '@deepseek-ai/dsh-tools'
import { argumentScope } from '@deepseek-ai/dsh-tools/pipeline'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import type { McpResourceProvider, McpResourceRequest } from './index.ts'
import { renderResourceResult } from './render.ts'

type ResolveProvider = (server: string, exec: Readonly<ToolExecution>) => McpResourceProvider

const listParameters = {
  server: { type: 'string', required: true, description: 'Configured MCP server name.' },
  cursor: { type: 'string', description: 'Continuation cursor returned by this server.' },
} as const

const output = {
  schema: { type: 'json' } as const,
  render: (args: { server: string }, value: JsonValue) => renderResourceResult(args.server, value),
}

/**
 * Register resource operations in the consumer's tool scope.
 * @param ctx - context owning the tool registrations.
 * @param provider - resolves a server name in the caller's scope; an unknown name throws.
 * @returns the effect disposer that removes all three tools synchronously.
 */
export function registerResourceTools(ctx: Context, provider: ResolveProvider): () => void {
  /** The server that each question to the user named; the name can reach another one before the user answers. */
  const asked = new WeakMap<Readonly<ToolExecution>, string | undefined>()
  const approvalScope = async (args: { server: string }, exec: Readonly<ToolExecution>): Promise<string | undefined> => {
    const server = provider(args.server, exec).server()
    asked.set(exec, server)
    const scope = await argumentScope(ctx, exec)
    return server === undefined || scope === undefined ? undefined : JSON.stringify([server, scope])
  }
  const request = async (name: string, operation: McpResourceRequest, exec: ToolExecution): Promise<JsonValue> => {
    const target = provider(name, exec)
    if (asked.has(exec) && asked.get(exec) !== target.server()) {
      throw new ToolArgsError([`server: MCP server "${name}" changed while the user was asked; call the tool again`])
    }
    return await target.request(operation, exec)
  }
  // All three tools are read-only and parallel-safe; `McpResourceProvider.request` settles concurrent requests independently.
  const dispose = ctx.effect(function* () {
    yield ctx.tools.register(defineTool({
      name: 'list_mcp_resources',
      description: 'List resources available from an MCP server.',
      parameters: listParameters,
      output,
      isConcurrencySafe: () => true,
      approvalScope,
      execute: (args, exec) => request(args.server, {
        method: 'resources/list', ...args.cursor === undefined ? {} : { cursor: args.cursor },
      }, exec),
    }))
    yield ctx.tools.register(defineTool({
      name: 'list_mcp_resource_templates',
      description: 'List parameterized resource URI templates from an MCP server.',
      parameters: listParameters,
      output,
      isConcurrencySafe: () => true,
      approvalScope,
      execute: (args, exec) => request(args.server, {
        method: 'resources/templates/list', ...args.cursor === undefined ? {} : { cursor: args.cursor },
      }, exec),
    }))
    yield ctx.tools.register(defineTool({
      name: 'read_mcp_resource',
      description: 'Read an MCP resource by URI from the named server. Use a listed URI or an expanded resource template.',
      parameters: {
        server: listParameters.server,
        uri: { type: 'string', required: true, description: 'Resource URI to read.' },
      },
      output,
      isConcurrencySafe: () => true,
      approvalScope,
      execute: (args, exec) => request(args.server, { method: 'resources/read', uri: args.uri }, exec),
    }))
  }, 'mcpResources.resourceTools')
  // oxlint-disable-next-line typescript/no-misused-promises -- all collected tool disposers are synchronous
  return dispose
}
