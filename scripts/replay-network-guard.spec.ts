import { spawn } from 'node:child_process'
import dns from 'node:dns'
import { lookup as namedLookup } from 'node:dns/promises'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import net, { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  blockedAttemptsMessage, installReplayNetworkGuard, isLocalHost, REPLAY_NETWORK_LOG_ENV, REPLAY_NETWORK_SETUP_FILE,
} from './replay-network-guard.ts'

// 192.0.2.0/24 is reserved for documentation, so a guard that failed to block it would still reach no one.
const OUTSIDE = '192.0.2.1'

let directory: string
let log: string
let restore: () => void

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'dsh-replay-guard-spec-'))
  log = join(directory, 'blocked.jsonl')
  writeFileSync(log, '')
  restore = installReplayNetworkGuard(log)
})

afterEach(() => {
  restore()
  rmSync(directory, { recursive: true, force: true })
})

const targets = (): string[] => readFileSync(log, 'utf8').split('\n').filter(Boolean)
  .map(line => (JSON.parse(line) as { target: string }).target)

const connectionError = (options: net.NetConnectOpts): Promise<Error> =>
  new Promise(resolve => net.connect(options).once('error', resolve))

async function withLoopbackServer<T>(run: (port: number) => Promise<T>): Promise<T> {
  const server = createServer(socket => socket.end('ok'))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    return await run((server.address() as AddressInfo).port)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

const read = (socket: net.Socket): Promise<string> => new Promise((resolve, reject) => {
  let text = ''
  socket.on('data', (chunk) => { text += String(chunk) }).once('end', () => { resolve(text) }).once('error', reject)
})

describe('replay network guard', () => {
  it.each([
    'localhost', 'app.localhost', '127.0.0.1', '127.9.9.9', '::1', '[::1]', '::ffff:127.0.0.1', '0.0.0.0',
  ])('treats %s as this machine', (host) => {
    expect(isLocalHost(host)).toBe(true)
  })

  it.each([
    'example.com', 'localhost.example.com', '127.example.com', '10.0.0.1', '::ffff:10.0.0.1', '2001:db8::1',
  ])('treats %s as another machine', (host) => {
    expect(isLocalHost(host)).toBe(false)
  })

  it('refuses an outside address and an outside name, and names both', async () => {
    const message = 'Keyless replay reaches only this machine; it blocked'
    expect((await connectionError({ host: OUTSIDE, port: 443 })).message).toContain(`${message} ${OUTSIDE}:443`)
    expect((await connectionError({ host: 'search.example.com', port: 443 })).message).toContain(`${message} search.example.com:443`)
    expect(targets()).toEqual([`${OUTSIDE}:443`, 'search.example.com:443'])
  })

  it('refuses fetch to an outside address', async () => {
    await expect(fetch(`https://${OUTSIDE}/search`)).rejects.toMatchObject({ cause: { code: 'ERR_REPLAY_NETWORK_BLOCKED' } })
    expect(targets()).toEqual([`${OUTSIDE}:443`])
  })

  it('refuses a name whose own lookup answers with an outside address', async () => {
    const error = await connectionError({
      host: 'pinned.example.com', port: 443, lookup: (_host, _options, callback) => { callback(null, [{ address: OUTSIDE, family: 4 }]) },
    })
    expect(error.message).toContain('it blocked pinned.example.com:443')
  })

  it('connects to a loopback server by address, by name and through a lookup a fixture supplies', async () => {
    await withLoopbackServer(async (port) => {
      expect(await read(net.connect(port, '127.0.0.1'))).toBe('ok')
      expect(await read(net.connect({ host: 'localhost', port }))).toBe('ok')
      expect(await read(net.connect({
        host: 'fixture.example.com', port, lookup: (_host, _options, callback) => { callback(null, [{ address: '127.0.0.1', family: 4 }]) },
      }))).toBe('ok')
    })
    expect(targets()).toEqual([])
  })

  it('refuses lookups of outside names and answers local ones', async () => {
    await expect(namedLookup('docs.example.com')).rejects.toThrow('it blocked docs.example.com')
    await expect(promisify(dns.lookup)('api.example.com')).rejects.toThrow('it blocked api.example.com')
    await expect(promisify(dns.lookup)('127.0.0.1')).resolves.toEqual({ address: '127.0.0.1', family: 4 })
    expect(targets()).toEqual(['docs.example.com', 'api.example.com'])
  })

  it('guards a Node process that preloads it', async () => {
    const script = `fetch('https://${OUTSIDE}/').catch(error => { console.log(error.cause.code) })`
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      env: {
        ...process.env,
        [REPLAY_NETWORK_LOG_ENV]: log,
        NODE_OPTIONS: `--import=${new URL('./replay-network-preload.ts', import.meta.url).href}`,
      },
    })
    let output = ''
    child.stdout.on('data', (chunk) => { output += String(chunk) })
    await new Promise(resolve => child.once('close', resolve))
    expect(output.trim()).toBe('ERR_REPLAY_NETWORK_BLOCKED')
    expect(targets()).toEqual([`${OUTSIDE}:443`])
  })

  it('lists each refused target once, with the recording that reached for it', () => {
    const line = JSON.stringify({ target: 'mcp.example.com:443', recording: '/snapshots/session/one/session.v4.jsonl' })
    expect(blockedAttemptsMessage('')).toBeUndefined()
    expect(blockedAttemptsMessage(`${line}\n${line}\n{"target":"x.example.com"}\n`)).toBe([
      'Keyless replay reaches only this machine. These attempts were blocked:',
      '  mcp.example.com:443 while replaying /snapshots/session/one/session.v4.jsonl',
      '  x.example.com',
    ].join('\n'))
  })

  it.each(['vitest.snapshot.config.ts', 'vitest.web.config.ts'])('is installed by %s', (config) => {
    expect(readFileSync(config, 'utf8')).toMatch(new RegExp(`setupFiles: \\[[^\\]]*'${REPLAY_NETWORK_SETUP_FILE.replaceAll('.', '\\.')}'`))
  })
})
