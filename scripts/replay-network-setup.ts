/**
 * Vitest setup that keeps a keyless replay on this machine.
 *
 * It guards the worker, passes the guard to every Node process the worker starts, and fails the test file when one of
 * them tried to leave. `DSH_SNAPSHOT=record` calls real providers and is left alone.
 * @module
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'
import { blockedAttemptsMessage, installReplayNetworkGuard, REPLAY_NETWORK_LOG_ENV } from './replay-network-guard.ts'

if (process.env.DSH_SNAPSHOT !== 'record') {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-replay-network-'))
  const log = join(directory, 'blocked.jsonl')
  writeFileSync(log, '')
  process.env[REPLAY_NETWORK_LOG_ENV] = log
  const preload = `--import=${new URL('./replay-network-preload.ts', import.meta.url).href}`
  process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS, preload].filter(Boolean).join(' ')
  installReplayNetworkGuard(log)

  afterAll(() => {
    const message = blockedAttemptsMessage(readFileSync(log, 'utf8'))
    rmSync(directory, { recursive: true, force: true })
    if (message !== undefined) throw new Error(message)
  })
}
