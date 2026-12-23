import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { reopenPresetSessions, requireLoadedPresets, requireReopenedSessions, savePresetSessions } from '../scripts/smoke-presets.ts'
import { registerPresetSmoke } from './fixtures/preset-smoke.mjs'

/** Failure the released packages reported while two presets mounted a plugin path that no longer existed. */
const RETIRED_PATH = 'Package subpath \'./list-agents\' is not defined by "exports"'

it('rejects a shipped preset that does not load and names its failure', () => {
  expect(() => requireLoadedPresets({
    shipped: ['standard', 'fast'],
    presets: [{ id: 'standard' }, { id: 'fast', broken: RETIRED_PATH }],
  })).toThrow(`fast: ${RETIRED_PATH}`)
})

it('rejects a shipped preset that never reached the registry, and a package without presets', () => {
  expect(() => requireLoadedPresets({ shipped: ['standard', 'audit-manual'], presets: [{ id: 'standard' }] }))
    .toThrow('audit-manual: not registered')
  expect(() => requireLoadedPresets({ shipped: [], presets: [{ id: 'standard' }] })).toThrow('declares no agent preset')
})

it('rejects a stored Session that fails, changes preset, or is not reported', () => {
  const saved = ['fast', 'audit-manual', 'chat', 'standard'].map(preset => ({ preset, sessionId: `session-${preset}` }))
  expect(() => { requireReopenedSessions(saved, [
    { preset: 'fast', error: `agent-preset/invalid: ${RETIRED_PATH}` },
    { preset: 'audit-manual', composed: 'standard' },
    { preset: 'standard', composed: 'standard' },
  ]) }).toThrow(/fast: agent-preset\/invalid.*\naudit-manual: reopened under standard\nchat: no answer$/u)
})

it('stores one Session per shipped preset and reopens each in the restarted Host', async () => {
  const saved = [{ preset: 'standard', sessionId: 'a' }, { preset: 'fast', sessionId: 'b' }]
  const first = vi.fn(async (operation: string) => operation === 'roster'
    ? { shipped: ['standard', 'fast'], presets: [{ id: 'fast' }, { id: 'standard' }, { id: 'mine', broken: 'user file' }] }
    : saved)
  await expect(savePresetSessions(first)).resolves.toEqual(saved)
  expect(first).toHaveBeenLastCalledWith('save', ['standard', 'fast'])
  const restarted = vi.fn(async () => saved.map(({ preset }) => ({ preset, composed: preset })))
  await expect(reopenPresetSessions(restarted, saved)).resolves.toBeUndefined()
  expect(restarted).toHaveBeenCalledWith('reopen', saved)
})

it('reads the shipped presets from the running composition, including agent files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'preset-smoke-files-'))
  onTestFinished(() => { rmSync(dir, { recursive: true, force: true }) })
  writeFileSync(join(dir, 'audit-autonomous.md'), '')
  const routes = new Map<string, (request: unknown, response: unknown) => Promise<void>>()
  registerPresetSmoke({
    effect: (register: () => unknown) => register(),
    webServer: { register: (route: { path: string; handler: (request: unknown, response: unknown) => Promise<void> }) => {
      routes.set(route.path, route.handler)
    } },
    loader: {
      await: async () => {},
      entries: () => [
        { options: { name: '@deepseek-ai/dsh-agent-preset', config: { id: 'audit-manual' } } },
        { options: { name: '@deepseek-ai/dsh-agent-preset', config: { id: 'off' } }, disabled: true },
        { options: { name: '@deepseek-ai/dsh-agent-preset/markdown' }, fiber: { effectiveConfig: { dirs: [`${process.env.HOME ?? homedir()}/.dsh/presets`, dir] } } },
        { options: { name: '@deepseek-ai/dsh-tool-bash' } },
      ],
    },
    agentPresets: { list: async () => [] },
  }, dir)
  let body = ''
  await routes.get('/desktop-smoke-presets/roster')!(
    { url: '/desktop-smoke-presets/roster?input=null' }, { end: (text: string) => { body = text } })
  expect(JSON.parse(body)).toEqual({ shipped: ['audit-manual', 'audit-autonomous'], presets: [] })
})
