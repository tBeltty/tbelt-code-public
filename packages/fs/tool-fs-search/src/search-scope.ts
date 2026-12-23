/**
 * What an approval for the session of one search covers: its arguments, its directory and the real path of the file or
 * directory it searches, so a link that was pointed elsewhere asks again.
 * @see [Session approvals](../README.md#session-approvals)
 * @module @deepseek-ai/dsh-tool-fs-search/src/search-scope
 */

import type { Context } from '@deepseek-ai/cordis'
import type { ExecHostContext, ExecHostRegistry, ExecHostRunner } from '@deepseek-ai/dsh-exec-host'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import { argumentScope } from '@deepseek-ai/dsh-tools/pipeline'
import type {} from '@deepseek-ai/dsh-working-directory'
import { z } from 'zod'

/** The directory a search runs in and the path it names, as the exec host resolves them. */
interface SearchRootRequest { readonly cwd: string | undefined; readonly path: string | undefined }

/** Exec-host side; sent as source text, so it references only its parameters. */
async function execHostSearchRoot({ cwd, path }: SearchRootRequest, host: ExecHostContext): Promise<string> {
  return host.fs.realpath(host.path.resolve(cwd ?? host.cwd, path ?? '.'))
}

/**
 * Create the `approvalScope` of both tools.
 * @param ctx - the plugin context; the exec-host function is defined while an `execHosts` service is loaded.
 * @returns the scope of one call. It is undefined, or rejects, when the searched path cannot be resolved.
 */
export function createSearchScope(
  ctx: Context,
): (args: { readonly path?: string }, exec: Readonly<ToolExecution>) => Promise<string | undefined> {
  let defined: { readonly execHosts: ExecHostRegistry; readonly root: ExecHostRunner<SearchRootRequest, string> } | undefined
  ctx.inject(['execHosts'], (scoped) => {
    defined = { execHosts: scoped.execHosts, root: scoped.execHosts.define(execHostSearchRoot, { result: z.string() }) }
    // One registry provides `execHosts` at a time, so its unload clears its own definition.
    scoped.effect(() => () => { defined = undefined })
  })
  return async ({ path }, exec) => {
    const { host, agent, signal } = exec
    if (host !== undefined) {
      if (defined === undefined) return undefined
      const root = await defined.root(defined.execHosts.handle(host.id), { cwd: host.cwd, path }, { signal })
      return JSON.stringify([exec.arguments, host.id, host.cwd, root])
    }
    const scope = await argumentScope(ctx, exec)
    if (scope === undefined || path === undefined || agent === undefined) return scope
    // ripgrep reads a leading `~` as a file name, where the filesystem provider reads the home directory.
    const named = path.startsWith('~') ? `./${path}` : path
    const root = await ctx.workingDirectory.canonical(named, signal, await ctx.workingDirectory.ensure(agent, signal))
    return root === undefined ? undefined : JSON.stringify([scope, root])
  }
}
