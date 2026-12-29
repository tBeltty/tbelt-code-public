/** The Desktop shell reuses authenticated Web RPC for analytics intake and the saved language. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectDesktopHost } from '../src/host-client.ts'

const url = 'http://127.0.0.1:45871/?token=fixture'
const cookie = 'dsh-auth-fixture=session'

function transport(preference?: string) {
  const namespaces = [
    { ns: 'locale', value: preference === undefined ? {} : { preference } },
  ]
  const send = vi.fn(async (_input: string, init: RequestInit) => {
    const { rpcId, method } = JSON.parse(init.body as string) as { rpcId: string; method: string }
    const value = method === 'settings/describe' ? { namespaces } : undefined
    return Response.json({ type: 'server-response', rpcId, result: { ok: true, value } })
  })
  vi.stubGlobal('fetch', send)
  return { send, namespaces }
}

afterEach(() => { vi.unstubAllGlobals() })

describe('desktop Host client', () => {
  it.each([['es', 'es'], [undefined, null]])('reads the language preference %s as %s with the explicit Host cookie', async (preference, expected) => {
    const host = transport(preference)
    expect(await connectDesktopHost(url, cookie).readLocalePreference()).toBe(expected)
    expect(host.send).toHaveBeenCalledOnce()
    const [input, init] = host.send.mock.calls[0]!
    expect(input).toBe('http://127.0.0.1:45871/api/settings/describe')
    expect(init).toMatchObject({ redirect: 'error', headers: { cookie } })
    expect(init).not.toHaveProperty('credentials')
  })

  it('rejects settings without a language namespace and unmatched RPC envelopes', async () => {
    const host = transport()
    host.namespaces.length = 0
    const client = connectDesktopHost(url, cookie)
    await expect(client.readLocalePreference()).rejects.toMatchObject({
      name: 'DesktopShellError', code: 'DESKTOP_HOST_INVALID_RESPONSE', message: 'desktop host: invalid locale preference',
    })
    host.send.mockResolvedValueOnce(Response.json({ type: 'server-response', rpcId: 'other', result: { ok: true } }))
    await expect(client.readLocalePreference()).rejects.toMatchObject({
      code: 'DESKTOP_HOST_REQUEST_FAILED', message: 'desktop host: Web RPC failed',
    })
  })

  it('submits native analytics through authenticated RPC with a bounded request', async () => {
    const host = transport()
    const event = { eventName: 'desktop_app_launch' as const, timestamp: 100, attributes: {} }
    await connectDesktopHost(url, cookie).report(event)
    const [input, init] = host.send.mock.calls.at(-1)!
    expect(input).toBe('http://127.0.0.1:45871/api/productAnalytics/report')
    expect(init.headers).toMatchObject({ cookie })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(init.body as string)).toMatchObject({ payload: { args: { event } } })
  })

  it('reports a request the Host refuses', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
    await expect(connectDesktopHost(url, cookie).readLocalePreference()).rejects.toMatchObject({
      code: 'DESKTOP_HOST_REQUEST_FAILED', message: 'desktop host: Web request failed',
    })
  })
})
