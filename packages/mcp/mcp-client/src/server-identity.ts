/**
 * Names the server that a connection reaches, so that an approval for the session covers that server only.
 * @module
 */

import { createHmac, randomBytes } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import { argumentScope } from '@deepseek-ai/dsh-tools/pipeline'
import type { Config } from './index.ts'

/** The digest covers secrets and reaches approval clients. A key that never leaves this process prevents guessing them. */
const KEY = randomBytes(32)

/**
 * Digest what selects the server and the account of one connection: the command, its arguments, environment and
 * directory, or the URL and its headers with the OAuth grant.
 * @param config - transport configuration with its credential templates resolved.
 * @param grantId - identity of the OAuth grant in use; token refresh keeps it and a new sign-in replaces it.
 * @returns text that is equal within this process only for the same server and account.
 */
export function serverIdentity(config: Config, grantId?: string): string {
  const target = config.transport === 'stdio'
    ? [config.command, config.args, entries(config.env), config.cwd]
    : [config.url, entries(config.headers), config.oauth?.credentialKey, grantId]
  return createHmac('sha256', KEY).update(JSON.stringify([config.transport, target])).digest('hex')
}

/**
 * What an approval for the session of a call covers: the same arguments on the same target, sent to the same server.
 * @param ctx - context with the optional `workingDirectory` service.
 * @param server - {@link serverIdentity} of the server that runs the call.
 * @param exec - the call that the user is asked about.
 * @returns the text that equal calls share; undefined when the Session's directory is unknown.
 */
export async function serverScope(ctx: Context, server: string, exec: Readonly<ToolExecution>): Promise<string | undefined> {
  const scope = await argumentScope(ctx, exec)
  return scope === undefined ? undefined : JSON.stringify([server, scope])
}

/** List a record in name order, which its configuration does not promise. */
function entries(record: Record<string, string>): Array<[string, string]> {
  return Object.entries(record).sort(([a], [b]) => a < b ? -1 : 1)
}
