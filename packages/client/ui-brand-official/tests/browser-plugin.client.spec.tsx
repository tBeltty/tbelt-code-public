// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import { apply as hostApply } from '../src/index.ts'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const FRAME = 'conversation.hero.frame'
/** Seats the plugin leaves to their declarer or to another plugin. */
const UNFILLED = ['sidebar.brand.mark', 'sidebar.brand.name', 'conversation.hero.brand.mark'] as const

async function bench(declare = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  // The plugin injects `theme` because the whale reads the `useTheme` standard prop that service's owner publishes.
  ctx.provide('theme', {} as never)
  const slots = ctx.get('slots') as SlotRegistry
  const declareHoles = () => slots.register({
    name: 'root',
    children: Object.fromEntries([...UNFILLED, FRAME].map(name => [name, {
      kind: name === FRAME ? 'hoc' : 'single',
      scope: 'root',
    }])),
  } as never, () => null)
  const disposeHoles = declare ? declareHoles() : undefined
  return { ctx, slots, declareHoles, disposeHoles }
}

describe('official browser-brand plugin', () => {
  it('keeps the host Loader entry inert', () => {
    expect(hostApply).not.toThrow()
  })

  it('declares the slot registry and the theme owner of the useTheme prop', () => {
    expect(inject).toEqual(['slots', 'theme'])
  })

  it.each(['local', 'official'])('fills only the blank-home frame in %s builds', async (profile) => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', profile)
    const subject = await bench()
    await subject.ctx.plugin({ inject: [...inject], apply }).await()
    expect(subject.slots.entries(FRAME)).toHaveLength(1)
    for (const seat of UNFILLED) expect(subject.slots.entries(seat)).toHaveLength(0)
  })

  it('fills the frame declared before or after apply and leaves it on teardown', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const before = await bench()
    const fiber = before.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(before.slots.entries(FRAME)).toHaveLength(1)

    before.disposeHoles?.()
    expect(before.slots.entries(FRAME)).toHaveLength(0)
    before.declareHoles()
    await Promise.resolve()
    expect(before.slots.entries(FRAME)).toHaveLength(1)

    await fiber.dispose()
    expect(before.slots.entries(FRAME)).toHaveLength(0)

    const after = await bench(false)
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    expect(after.slots.entries(FRAME)).toHaveLength(0)
    after.declareHoles()
    await Promise.resolve()
    expect(after.slots.entries(FRAME)).toHaveLength(1)
  })

  it('registers the whale as a self-contained frame layer', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const subject = await bench()
    const fiber = subject.ctx.plugin({ inject: [...inject], apply })
    try {
      await fiber.await()
      const [entry] = subject.slots.entries(FRAME)
      expect(entry?.options.id).toBe('pixel-whale')
      expect(entry?.inject).toBeUndefined()
    } finally {
      await fiber.dispose()
    }
  })
})
