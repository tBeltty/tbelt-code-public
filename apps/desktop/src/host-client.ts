/** Native HTTP client for the Desktop Host: analytics intake and the saved language preference. */

import { randomUUID } from 'node:crypto'
import type { ProductEvent } from '@deepseek-ai/dsh-client-product-analytics/types'
import { DesktopShellError } from './shell-error.ts'

/** Operations the Desktop shell performs against the running Host. */
export interface DesktopHostClient {
  /** @param event - desktop-owned fields. @returns after local Host intake; the Host drops the event while collection is disabled. */
  report(event: ProductEvent): Promise<void>
  /** @returns The saved UI language, or null when the user chose none. */
  readLocalePreference(): Promise<string | null>
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Build the native HTTP client for an already authenticated Host. The cookie travels in each request
 * and never enters Electron's cookie store, where one cookie per Host port would pile up.
 * @param hostUrl - URL supplied by the running Desktop Host.
 * @param cookie - Cookie header returned by `authenticateWebHost` for that Host.
 * @returns the Host operations the shell needs, over standard RPC.
 */
export function connectDesktopHost(hostUrl: string, cookie: string): DesktopHostClient {
  const origin = new URL(hostUrl).origin
  const invoke = async (
    request: { namespace: string; method: string; args: Record<string, unknown> },
    signal?: AbortSignal,
  ): Promise<unknown> => {
    const rpcId = randomUUID()
    const method = `${request.namespace}/${request.method}`
    const response = await fetch(new URL(`/api/${method}`, origin).href, {
      method: 'POST', redirect: 'error', ...(signal === undefined ? {} : { signal }),
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ type: 'client-request', rpcId, method, payload: { args: request.args } }),
    })
    if (!response.ok) throw new DesktopShellError('desktop host: Web request failed', 'DESKTOP_HOST_REQUEST_FAILED')
    const envelope: unknown = await response.json()
    if (!record(envelope) || envelope.type !== 'server-response' || envelope.rpcId !== rpcId
      || !record(envelope.result) || envelope.result.ok !== true) {
      throw new DesktopShellError('desktop host: Web RPC failed', 'DESKTOP_HOST_REQUEST_FAILED')
    }
    return envelope.result.value
  }
  return {
    async report(event) { await invoke({ namespace: 'productAnalytics', method: 'report', args: { event } }, AbortSignal.timeout(1000)) },
    async readLocalePreference() {
      const settings = await invoke({ namespace: 'settings', method: 'describe', args: {} })
      if (!record(settings) || !Array.isArray(settings.namespaces)) throw new DesktopShellError('desktop host: missing settings namespaces', 'DESKTOP_HOST_INVALID_RESPONSE')
      const locale: unknown = settings.namespaces.find((item: unknown) => record(item) && item.ns === 'locale')
      if (!record(locale) || !record(locale.value)
        || (locale.value.preference !== undefined && typeof locale.value.preference !== 'string')) {
        throw new DesktopShellError('desktop host: invalid locale preference', 'DESKTOP_HOST_INVALID_RESPONSE')
      }
      return locale.value.preference ?? null
    },
  }
}
