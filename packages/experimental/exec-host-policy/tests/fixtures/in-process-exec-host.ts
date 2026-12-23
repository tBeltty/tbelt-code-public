/** Test execution host whose daemon serves the protocol in this process; its `env.cwd` is this process's directory. */
import { PassThrough } from 'node:stream'
import type { Context } from '@deepseek-ai/cordis'
import { serveConnection } from '@deepseek-ai/dsh-exec-host/src/daemon.ts'
import type { ToolHostTarget } from '@deepseek-ai/dsh-tools'

/**
 * Register an execution host served in this process.
 * @param ctx - context with `execHosts`.
 * @param handle - execution host handle.
 * @param displayName - user-facing name.
 * @returns the registration disposer.
 */
export function registerInProcessExecHost(ctx: Context, handle: string, displayName = handle): () => void {
  return ctx.execHosts.register({ handle: ctx.execHosts.handle(handle), displayName }, {
    async open() {
      const toDaemon = new PassThrough()
      const toHost = new PassThrough()
      const ended = serveConnection({ input: toDaemon, output: toHost, mechanisms: ['transport'], authTimeoutMs: 1000 })
      return { input: toHost, output: toDaemon, security: { kind: 'authenticated-transport' }, ended, close: () => { toDaemon.end() } }
    },
  })
}

/**
 * Read where a call runs, to compare it with a literal.
 * @param target - `exec.host` of the call.
 * @returns the host and directory, without the function that identifies the machine; undefined for the local machine.
 */
export function placeOf(target: ToolHostTarget | undefined): ToolHostTarget | undefined {
  if (target === undefined) return undefined
  const { id, cwd } = target
  return { id, ...cwd === undefined ? {} : { cwd } }
}
