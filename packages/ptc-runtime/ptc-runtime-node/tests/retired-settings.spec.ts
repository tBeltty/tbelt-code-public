import { Context } from '@deepseek-ai/cordis'
import { expect, it } from 'vitest'
import { retiredExecutionWarning } from '../src/config.ts'
import type { Config } from '../src/index.ts'
import { mountRuntime } from './setup.ts'

it.each<[Config, string]>([
  [{ executionMode: 'per-call' }, 'executionMode: per-call'],
  [{ executionMode: 'vm-script', scriptPersistence: true }, 'executionMode: vm-script, scriptPersistence: true'],
  [{ replScoped: false }, 'replScoped: false'],
])('mounts with the retired settings %o and warns once', async (config, named) => {
  const ctx = new Context()

  const { runtime } = await mountRuntime(ctx, config)

  expect(runtime.retainsState).toBe(true)
  const warnings = ctx.logger.buffer.filter(message => message.type === 'warn').map((message): unknown => message.args[0])
  expect(warnings).toEqual([
    `ptc-runtime-node: ${named} no longer has an effect and is ignored; programs run as scoped REPL input`,
  ])
})

it('stays silent for the former defaults and an absent setting', () => {
  expect(retiredExecutionWarning({ executionMode: 'persistent-in-memory', scriptPersistence: false, replScoped: true }))
    .toBeUndefined()
  expect(retiredExecutionWarning({ timeoutMs: 1_000 })).toBeUndefined()
})
