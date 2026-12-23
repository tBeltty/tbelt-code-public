/** The permission that an approval "for this session" of one call gives. @module */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-working-directory'
import type { ToolExecution } from './contracts.ts'

/**
 * Name the permission to repeat one call: the same question, and the same {@link ToolDefinition.approvalScope} or,
 * for a definition without it, the same arguments from the same directory, on the same machine as {@link targetScope} says.
 * @param ctx - context with the optional `workingDirectory` and `fs` services.
 * @param exec - the call that the user is asked about.
 * @param reason - the question.
 * @returns text that only requests for the same permission share; undefined when the scope of the call is unknown.
 */
export async function callSessionGrant(
  ctx: Context, exec: Readonly<ToolExecution>, reason: string | undefined,
): Promise<string | undefined> {
  let scope: string | undefined
  try {
    scope = await targetScope(ctx, exec, await (exec.definition?.approvalScope?.(exec.arguments, exec) ?? argumentScope(ctx, exec)))
  } catch (_unknownScope: unknown) {
    // Without a scope the approval covers one call, and a call that cannot run reports its own failure.
    return undefined
  }
  return scope === undefined ? undefined : JSON.stringify([reason ?? null, scope])
}

/**
 * Compare a call by its arguments, its target and the Session's directory, as for a definition without
 * {@link ToolDefinition.approvalScope}. A definition that limits only some of its calls returns this for the others.
 * @param ctx - context with the optional `workingDirectory` service.
 * @param exec - the call that the user is asked about.
 * @returns the text that equal calls share; undefined when the directory is unknown.
 */
export async function argumentScope(ctx: Context, exec: Readonly<ToolExecution>): Promise<string | undefined> {
  if (exec.host !== undefined) return JSON.stringify([exec.arguments, exec.host.id, exec.host.cwd ?? null])
  const directories = ctx.get('workingDirectory')
  if (exec.agent === undefined || directories === undefined) return undefined
  const directory = await directories.canonical(await directories.ensure(exec.agent, exec.signal), exec.signal)
  return directory === undefined ? undefined : JSON.stringify([exec.arguments, directory])
}

/**
 * Limit the scope of a call to the machine that runs it. {@link callSessionGrant} applies it to every scope; a tool
 * that asks for an approval itself applies it to the scope that it sends.
 * @param ctx - context with the optional `fs` service, whose provider can be connected to another machine.
 * @param exec - the call that the user is asked about.
 * @param scope - what the call does and where, without the machine; undefined when it is unknown.
 * @returns the scope with the identity of its machine; undefined when either one is unknown.
 */
export async function targetScope(
  ctx: Context, exec: Pick<ToolExecution, 'host' | 'signal'>, scope: string | undefined,
): Promise<string | undefined> {
  if (scope === undefined) return undefined
  if (exec.host === undefined) {
    const connection = ctx.get('fs')?.connection
    return connection === undefined ? scope : JSON.stringify([scope, connection])
  }
  const identity = await exec.host.identify?.(exec.signal)
  return identity === undefined ? undefined : JSON.stringify([scope, identity])
}
