/** The rule table of a running plugin: live edits and the Settings page policy. */

import { expect, it, onTestFinished } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import * as permissionRules from '@deepseek-ai/dsh-permission-rules'
import type { PermissionRule } from '@deepseek-ai/dsh-permission-rules'
import { liveConfig, omitsGeneratedPage } from '../../../settings/settings/tests/live-config.ts'

const rule = (priority: number): PermissionRule => ({ priority, match: { tool: 'bash' }, outcome: 'ask' })

/** A Tools service that accepts the guard; no call runs here. */
function provideTools(ctx: Context): void {
  ctx.provide('tools', { guard: () => () => {} } as never)
}

it('applies an edited table and keeps the last valid one when an edit breaks it', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  provideTools(ctx)
  const live = await liveConfig(ctx, permissionRules, { rules: [rule(1)] })
  const priorities = (): number[] => ctx.permissionRules.get().map(entry => entry.priority)
  expect(priorities()).toEqual([1])
  await live.update({ rules: [rule(3), rule(2)] })
  expect(priorities()).toEqual([2, 3])
  await live.update({ rules: [rule(4), rule(4)] })
  expect(priorities()).toEqual([2, 3])
})

it('keeps its own instance off the generated Settings pages', () => omitsGeneratedPage((ctx) => {
  provideTools(ctx)
  return ctx.plugin(permissionRules)
}))
