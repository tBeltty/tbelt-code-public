/**
 * The client tree of the terminal: a Cordis root holding the data-tier client
 * plugins every Remote client needs (Connection, Gateway, Remote proxies, file
 * upload, Session controller, job and workspace controllers), booted from the same `lib/client.js` bundles the
 * browser loads, over an {@link InProcessTransport}. No UI plugin is loaded.
 * @module @deepseek-ai/dsh-terminal-client/client-tree
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { TerminalClientError } from './error.ts'
import { NodeModuleTable } from './module-table.ts'
import type { InProcessTransport } from './carrier.ts'
import type { ClientServicesPort } from './ports.ts'

/** Client plugins of the data tier, in dependency order. */
export const CLIENT_ROSTER: readonly string[] = [
  '@deepseek-ai/dsh-typert-registry',
  '@deepseek-ai/dsh-client-connection',
  '@deepseek-ai/dsh-api-gateway',
  '@deepseek-ai/dsh-api-remotes',
  '@deepseek-ai/dsh-client-file-upload',
  '@deepseek-ai/dsh-api-session-controller',
  '@deepseek-ai/dsh-api-job-controller',
  '@deepseek-ai/dsh-api-workspace-controller',
]

/** The Client store every client bundle takes as an external. */
const STORE_SPECIFIER: string = '@deepseek-ai/dsh-client-store'

/** The Connection plugin, which the tree installs with its own transport. */
const CONNECTION_SPECIFIER = '@deepseek-ai/dsh-client-connection'

/** The services a tree hands to the terminal; their plugins mount one after another. */
const TERMINAL_SERVICES = ['sessions', 'remote', 'jobs', 'workspaces', 'fileUpload'] as const satisfies readonly (keyof ClientServicesPort)[]

/** Longest wait for the first connection generation. */
const CONNECT_TIMEOUT_MS = 30_000

/** The Cordis calls the tree uses; the real class comes from `@deepseek-ai/cordis`. */
interface ClientRoot {
  plugin(plugin: unknown): unknown
  get(name: string): unknown
  inject(names: readonly string[], callback: () => void): unknown
  fiber: { dispose(): Promise<void> }
}

/** The Connection bundle's export for a client that brings its own transport. */
interface ConnectionBundle {
  installConnection(ctx: unknown, options: {
    readonly transport: InProcessTransport
    readonly interactions: 'answer'
  }): void
}

/** Page global the file-upload plugin reads when it applies. */
interface FileUploadGlobal {
  __DSH_FILE_UPLOAD__?: unknown
}

/** A running client tree. */
export interface ClientTree {
  /** The services the terminal uses. */
  readonly services: ClientServicesPort
  /** Stop the plugins and withdraw the file-upload global. */
  dispose(): Promise<void>
}

/** What a tree is built from; the defaults are the installed packages. */
export interface ClientTreeSources {
  /** The Cordis module, which the bundles take as an external. */
  readonly cordis: { readonly Context: new () => unknown }
  /** The Client store module, which the bundles take as an external. */
  readonly store: object
  /** The Zod module, which the bundles take as an external. */
  readonly zod: object
  /** Client plugins to mount, in dependency order. */
  readonly roster: readonly string[]
  /**
   * Locate the browser bundle of a plugin.
   * @param specifier - package name of the plugin.
   * @returns the absolute path of its browser bundle.
   */
  readonly bundleFile: (specifier: string) => string
}

/**
 * Resolve the browser bundle of a client plugin from the installed packages. Node resolves `<package>/client` to the
 * ESM build of a package that has one, so this reads the `default` target, which is always the browser bundle.
 * @param specifier - package name of the plugin.
 * @returns the absolute path of its browser bundle.
 * @throws when the package has no built client bundle, which means the client artifacts were not built.
 */
function installedBundleFile(specifier: string): string {
  const require = createRequire(import.meta.url)
  try {
    const manifest = require.resolve(`${specifier}/package.json`)
    const { exports } = JSON.parse(readFileSync(manifest, 'utf8')) as { exports: { './client': { default: string } } }
    return require.resolve(join(dirname(manifest), exports['./client'].default))
  } catch (error) {
    throw new TerminalClientError(
      `terminal client: cannot find the built client bundle of ${specifier}; run the client build first`,
      'TERMINAL_CLIENT_BUNDLE_NOT_FOUND',
      { cause: error },
    )
  }
}

/**
 * The installed Cordis, Client store, Zod and bundles.
 * @returns the sources of a production tree.
 */
export async function installedSources(): Promise<ClientTreeSources> {
  const [cordis, store, zod] = await Promise.all([
    import('@deepseek-ai/cordis'),
    // A computed specifier keeps the Client program's sources out of this Host program.
    import(STORE_SPECIFIER) as Promise<object>,
    import('zod'),
  ])
  return { cordis, store, zod, roster: CLIENT_ROSTER, bundleFile: installedBundleFile }
}

/**
 * A plugin that installs the Connection over the in-process transport, with default recovery timing.
 * @param bundle - exports of the Connection bundle.
 * @param transport - the carrier to the Host.
 * @returns the plugin to mount instead of the bundle.
 */
function connectionPlugin(bundle: object, transport: InProcessTransport): object {
  return {
    name: 'connection',
    apply(ctx: unknown) { (bundle as ConnectionBundle).installConnection(ctx, { transport, interactions: 'answer' }) },
  }
}

/**
 * Wait until the Connection holds its first generation and every service of the terminal exists.
 * @param root - the client root.
 * @returns resolves when connected.
 * @throws when no generation is established within the timeout.
 */
function connected(root: ClientRoot): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new TerminalClientError(
        `terminal client: no connection to the Host within ${String(CONNECT_TIMEOUT_MS / 1000)} seconds`,
        'TERMINAL_CLIENT_CONNECTION_TIMEOUT',
      ))
    }, CONNECT_TIMEOUT_MS)
    root.inject(['connection', ...TERMINAL_SERVICES], () => {
      const connection = root.get('connection') as {
        state: { getSnapshot(): string | undefined; subscribe(listener: () => void): () => void }
      }
      const settle = (): boolean => {
        if (connection.state.getSnapshot() !== 'connected') return false
        clearTimeout(timer)
        resolve()
        return true
      }
      if (!settle()) {
        const unsubscribe = connection.state.subscribe(() => {
          if (settle()) unsubscribe()
        })
      }
    })
  })
}

/**
 * Boot the client tree over an in-process transport.
 * @param transport - the carrier to the Host.
 * @param sources - Cordis, the store, Zod and the bundles; {@link installedSources} for a production tree.
 * @returns the running tree once the first connection generation is established.
 */
export async function bootClientTree(
  transport: InProcessTransport,
  sources: ClientTreeSources,
): Promise<ClientTree> {
  const { cordis, store, zod, roster, bundleFile } = sources
  const table = new NodeModuleTable({ '@deepseek-ai/cordis': cordis, '@deepseek-ai/dsh-client-store': store, zod })
  for (const specifier of roster) table.load(bundleFile(specifier))

  const globals = globalThis as FileUploadGlobal
  const previousUpload = globals.__DSH_FILE_UPLOAD__
  globals.__DSH_FILE_UPLOAD__ = { fetch: transport.fetch }
  const restore = (): void => { globals.__DSH_FILE_UPLOAD__ = previousUpload }

  const root = new cordis.Context() as ClientRoot
  try {
    for (const specifier of roster) {
      const bundle = table.require(specifier)
      // Its own `apply` expects a page: Host-synced config, and a `location` before it answers Host events.
      root.plugin(specifier === CONNECTION_SPECIFIER ? connectionPlugin(bundle, transport) : bundle)
    }
    await connected(root)
  } catch (error) {
    await root.fiber.dispose()
    restore()
    throw error
  }
  return {
    services: {
      sessions: root.get('sessions') as ClientServicesPort['sessions'],
      remote: root.get('remote') as ClientServicesPort['remote'],
      jobs: root.get('jobs') as ClientServicesPort['jobs'],
      workspaces: root.get('workspaces') as ClientServicesPort['workspaces'],
      fileUpload: root.get('fileUpload') as ClientServicesPort['fileUpload'],
    },
    async dispose() {
      await root.fiber.dispose()
      restore()
    },
  }
}
