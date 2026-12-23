/**
 * Block every connection that leaves this machine during a keyless replay.
 *
 * `scripts/replay-network-setup.ts` installs the guard in the Vitest worker and preloads this module, through
 * `NODE_OPTIONS`, in every Node process the worker starts. A blocked attempt fails with
 * {@link ReplayNetworkError} and adds one line to the file that {@link REPLAY_NETWORK_LOG_ENV} names, so the test
 * file fails even when the product turns the error into an ordinary tool result.
 *
 * The guard covers TCP, TLS and name resolution of Node processes. Programs that are not Node keep their own network
 * access, and so do UDP sockets.
 * @module
 */

import dns from 'node:dns'
import { appendFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import net from 'node:net'

/** Names the file that receives one JSON line per blocked attempt. Its presence turns the preload on. */
export const REPLAY_NETWORK_LOG_ENV = 'DSH_REPLAY_NETWORK_LOG'

/** The `setupFiles` entry that installs the guard; every replay configuration lists it. */
export const REPLAY_NETWORK_SETUP_FILE = './scripts/replay-network-setup.ts'

/** One attempt the guard refused. */
export interface BlockedAttempt {
  /** Host and port, or the host alone for a name lookup or a browser request. */
  readonly target: string
  /** Recorded session the process was replaying, when its environment names one. */
  readonly recording?: string | undefined
}

/** Failure that a blocked connection or lookup reports to its caller. */
export class ReplayNetworkError extends Error {
  /** Node-style code for callers that classify connection failures. */
  readonly code = 'ERR_REPLAY_NETWORK_BLOCKED'

  /** @param target - host and port, or the host alone for a name lookup. */
  constructor(target: string) {
    super(`Keyless replay reaches only this machine; it blocked ${target}. Serve the recorded answer from a loopback fixture.`)
    this.name = 'ReplayNetworkError'
  }
}

/**
 * Whether a host names this machine without a network lookup.
 * @param host - host name or IP literal, with or without IPv6 brackets.
 * @returns `true` for loopback and unspecified addresses and for `localhost` names.
 */
export function isLocalHost(host: string): boolean {
  const name = host.toLowerCase().replace(/^\[|\]$/g, '')
  if (name === 'localhost' || name.endsWith('.localhost')) return true
  const address = name.startsWith('::ffff:') ? name.slice('::ffff:'.length) : name
  if (net.isIPv4(address)) return address.startsWith('127.') || address === '0.0.0.0'
  return address === '::1' || address === '::'
}

/**
 * Add one attempt to a log.
 * @param log - file that receives the line.
 * @param target - what the process tried to reach.
 */
export function recordBlockedAttempt(log: string, target: string): void {
  const attempt: BlockedAttempt = { target, recording: process.env.DSH_SNAPSHOT_FILE }
  appendFileSync(log, `${JSON.stringify(attempt)}\n`)
}

/**
 * Describe the refused attempts of one test file.
 * @param log - content of the attempt log.
 * @returns the failure text, or `undefined` when nothing was refused.
 */
export function blockedAttemptsMessage(log: string): string | undefined {
  const attempts = log.split('\n').filter(line => line !== '').map(line => JSON.parse(line) as BlockedAttempt)
  if (attempts.length === 0) return undefined
  const lines = new Set(attempts.map(({ target, recording }) =>
    recording === undefined ? `  ${target}` : `  ${target} while replaying ${recording}`))
  return ['Keyless replay reaches only this machine. These attempts were blocked:', ...lines].join('\n')
}

/** The fields of a merged `Socket.connect` target that decide where it goes. */
interface ConnectTarget {
  readonly path?: string
  readonly host?: string
  readonly port?: number | string
  readonly lookup?: net.LookupFunction
}

/** Read the target from any `Socket.connect` overload, including the merged array `net.connect` passes. */
function connectTarget(args: readonly unknown[]): ConnectTarget {
  const [first, second] = Array.isArray(args[0]) ? args[0] as unknown[] : args
  if (typeof first === 'object' && first !== null) return first
  if (typeof first === 'string' && !/^\d+$/.test(first)) return { path: first }
  return { port: Number(first), ...typeof second === 'string' ? { host: second } : {} }
}

/** Whether a lookup of this host stays on the machine; Node answers literals and an empty host without a query. */
function isLocalLookup(host: unknown): boolean {
  return typeof host !== 'string' || host === '' || net.isIP(host) !== 0 || isLocalHost(host)
}

/**
 * Refuse outgoing connections and lookups of this process from now on.
 * @param log - file that receives one line per refused attempt.
 * @returns restores the original functions.
 */
export function installReplayNetworkGuard(log: string): () => void {
  const refuse = (target: string): ReplayNetworkError => {
    recordBlockedAttempt(log, target)
    return new ReplayNetworkError(target)
  }
  const connect = Reflect.get(net.Socket.prototype, 'connect')
  const { lookup } = dns
  const { lookup: lookupPromise } = dns.promises

  net.Socket.prototype.connect = new Proxy(connect, {
    apply(original, socket: net.Socket, args: unknown[]): net.Socket {
      const target = connectTarget(args)
      const host = target.host ?? 'localhost'
      const label = `${host}:${String(target.port)}`
      // A caller's own lookup may map a fixture name to loopback, so its answer decides; any other name is refused unresolved.
      const mayConnect = target.path !== undefined || isLocalHost(host) || (net.isIP(host) === 0 && target.lookup !== undefined)
      if (!mayConnect) {
        const error = refuse(label)
        process.nextTick(() => { socket.destroy(error) })
        return socket
      }
      socket.on('lookup', (_error: Error | null, address?: string) => {
        if (address !== undefined && !isLocalHost(address) && !socket.destroyed) socket.destroy(refuse(label))
      })
      return Reflect.apply(original, socket, args) as net.Socket
    },
  })
  dns.lookup = new Proxy(lookup, {
    apply(original, owner, args: unknown[]): unknown {
      if (isLocalLookup(args[0])) return Reflect.apply(original, owner, args)
      const callback = args.at(-1) as (error: Error) => void
      process.nextTick(callback, refuse(String(args[0])))
      return {}
    },
  })
  dns.promises.lookup = new Proxy(lookupPromise, {
    apply(original, owner, args: unknown[]): unknown {
      return isLocalLookup(args[0]) ? Reflect.apply(original, owner, args) : Promise.reject(refuse(String(args[0])))
    },
  })
  syncBuiltinESMExports()

  return () => {
    net.Socket.prototype.connect = connect
    dns.lookup = lookup
    dns.promises.lookup = lookupPromise
    syncBuiltinESMExports()
  }
}
