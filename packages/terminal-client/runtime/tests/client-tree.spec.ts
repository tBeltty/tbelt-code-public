import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as cordis from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bootClientTree, CLIENT_ROSTER, installedSources } from '../src/client-tree.ts'
import type { ClientTreeSources } from '../src/client-tree.ts'
import type { InProcessTransport } from '../src/carrier.ts'

let dir: string
let transport: InProcessTransport
const globals = globalThis as { __DSH_FILE_UPLOAD__?: unknown }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'terminal-tree-'))
  transport = {
    fetch: () => Promise.resolve(new Response()),
    openStream: async function* () { /* never opened */ },
    ownsHost: true,
  }
  globals.__DSH_FILE_UPLOAD__ = 'previous-upload'
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
  delete globals.__DSH_FILE_UPLOAD__
  vi.useRealTimers()
})

/** A plugin bundle whose factory returns `module` source text. */
function plugin(id: string, module: string): string {
  const file = join(dir, `${id.replace(/\W/gu, '_')}.js`)
  writeFileSync(file, `window.__ModuleLoader__.load({ id: ${JSON.stringify(id)}, factory: (require) => (${module}) })\n`)
  return file
}

/** Sources whose `connection` reports `states` in order, one per change, and whose `sessions`/`remote` are markers. */
function sources(states: readonly string[], extra: Partial<ClientTreeSources> = {}, initial?: string): ClientTreeSources {
  const files = new Map<string, string>([
    ['@t/connection', plugin('@t/connection', `{
      name: 'connection',
      apply(ctx) {
        let current = ${JSON.stringify(initial)}
        const listeners = new Set()
        ctx.provide('connection', { state: {
          getSnapshot: () => current,
          subscribe: (listener) => { listeners.add(listener); return () => listeners.delete(listener) },
        } })
        const states = ${JSON.stringify(states)}
        let index = 0
        const advance = () => {
          if (index >= states.length) return
          current = states[index++]
          for (const listener of [...listeners]) listener()
          setTimeout(advance, 1)
        }
        setTimeout(advance, 1)
      },
    }`)],
    ['@t/sessions', plugin('@t/sessions', `{
      name: 'sessions',
      apply(ctx) { for (const kind of ['sessions', 'remote', 'jobs', 'workspaces']) ctx.provide(kind, { kind }) },
    }`)],
    // Mounts later than the others, as a plugin that waits for its Remote namespace does.
    ['@t/upload', plugin('@t/upload', `{
      name: 'upload',
      apply(ctx) { setTimeout(() => ctx.provide('fileUpload', { kind: 'fileUpload' }), 5) },
    }`)],
  ])
  return {
    cordis,
    store: {},
    zod: {},
    roster: ['@t/connection', '@t/sessions', '@t/upload'],
    bundleFile: specifier => files.get(specifier)!,
    ...extra,
  }
}

describe('client tree', () => {
  it('connects, waits for every service of the terminal, and withdraws the upload hook on dispose', async () => {
    const tree = await bootClientTree(transport, sources(['connecting', 'connected']))
    expect(tree.services).toEqual({
      sessions: { kind: 'sessions' }, remote: { kind: 'remote' }, jobs: { kind: 'jobs' },
      workspaces: { kind: 'workspaces' }, fileUpload: { kind: 'fileUpload' },
    })
    expect(globals.__DSH_FILE_UPLOAD__).toEqual({ fetch: transport.fetch })
    await tree.dispose()
    expect(globals.__DSH_FILE_UPLOAD__).toBe('previous-upload')
  })

  it('installs the Connection over the in-process transport and answers Host events', async () => {
    const id = '@deepseek-ai/dsh-client-connection'
    const connection = plugin(id, `{
      apply() { throw new Error('the page entry was mounted') },
      installConnection(ctx, options) {
        require('@deepseek-ai/dsh-client-store').options = options
        ctx.provide('connection', { state: { getSnapshot: () => 'connected', subscribe: () => () => {} } })
      },
    }`)
    const base = sources([])
    const tree = await bootClientTree(transport, {
      ...base,
      roster: [id, '@t/sessions', '@t/upload'],
      bundleFile: specifier => specifier === id ? connection : base.bundleFile(specifier),
    })
    expect(base.store).toEqual({ options: { transport, interactions: 'answer' } })
    await tree.dispose()
  })

  it('gives the bundles the Client store and Zod modules', async () => {
    const base = sources([], {}, 'connected')
    const reader = plugin('@t/reader', `{
      name: 'reader',
      apply() { require('@deepseek-ai/dsh-client-store').zod = require('zod') },
    }`)
    const tree = await bootClientTree(transport, {
      ...base,
      roster: [...base.roster, '@t/reader'],
      bundleFile: specifier => specifier === '@t/reader' ? reader : base.bundleFile(specifier),
    })
    expect((base.store as { zod?: unknown }).zod).toBe(base.zod)
    await tree.dispose()
  })

  it('continues at once when the Connection is already connected', async () => {
    const tree = await bootClientTree(transport, sources([], {}, 'connected'))
    await tree.dispose()
  })

  it('waits for the Connection when every service exists before it connects', async () => {
    const base = sources([])
    // Its state changes only once somebody listens, so the services are always there first.
    const connection = plugin('@t/late-connection', `{
      name: 'connection',
      apply(ctx) {
        const seen = require('@deepseek-ai/dsh-client-store').seen = []
        let current
        ctx.provide('connection', { state: {
          getSnapshot: () => current,
          subscribe(listener) {
            queueMicrotask(() => {
              for (current of ['connecting', 'connected']) { seen.push(current); listener() }
            })
            return () => { seen.push('unsubscribed') }
          },
        } })
      },
    }`)
    const tree = await bootClientTree(transport, {
      ...base,
      roster: ['@t/late-connection', '@t/sessions', '@t/upload'],
      bundleFile: specifier => specifier === '@t/late-connection' ? connection : base.bundleFile(specifier),
    })
    expect(base.store).toEqual({ seen: ['connecting', 'connected', 'unsubscribed'] })
    await tree.dispose()
  })

  it('stops waiting and restores the globals when no connection arrives', async () => {
    vi.useFakeTimers()
    const booting = bootClientTree(transport, sources([])).catch((error: unknown) => error)
    await vi.advanceTimersByTimeAsync(30_001)
    expect(await booting).toMatchObject({ code: 'TERMINAL_CLIENT_CONNECTION_TIMEOUT', message: expect.stringContaining('no connection to the Host within 30 seconds') as string })
    expect(globals.__DSH_FILE_UPLOAD__).toBe('previous-upload')
  })

  it('names the bundle that was not built', async () => {
    const real = await installedSources()
    expect(real.roster).toBe(CLIENT_ROSTER)
    expect(() => real.bundleFile('@deepseek-ai/dsh-not-a-package')).toThrow(expect.objectContaining({
      code: 'TERMINAL_CLIENT_BUNDLE_NOT_FOUND',
      message: expect.stringContaining('cannot find the built client bundle of @deepseek-ai/dsh-not-a-package') as string,
    }))
  })

  it('picks the browser bundle of a package that also ships an ESM build for Node', async () => {
    const { bundleFile } = await installedSources()
    const found = (): string => {
      try {
        return bundleFile('@deepseek-ai/dsh-client-connection')
      } catch (error) {
        // A checkout without built artifacts names the file it looked for.
        return String((error as Error).cause)
      }
    }
    expect(found()).toContain('client.browser.js')
  })

  it('reports a bundle that fails to load before touching the globals', async () => {
    const failing = sources(['connected'], { bundleFile: () => { throw new Error('bundle missing') } })
    await expect(bootClientTree(transport, failing)).rejects.toThrow('bundle missing')
    expect(globals.__DSH_FILE_UPLOAD__).toBe('previous-upload')
  })
})
