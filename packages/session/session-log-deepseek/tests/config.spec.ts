import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('session-log upload configuration', () => {
  it.each([
    { lane: 'ordinary process', vitest: undefined, snapshot: undefined },
    { lane: 'Vitest', vitest: 'true', snapshot: undefined },
    { lane: 'snapshot process', vitest: undefined, snapshot: '1' },
    { lane: 'Vitest snapshot', vitest: 'true', snapshot: '1' },
    { lane: 'empty Vitest marker', vitest: '', snapshot: undefined },
    { lane: 'empty snapshot marker', vitest: undefined, snapshot: '' },
  ])('leaves upload off for $lane and honors an explicit choice', async ({ vitest, snapshot }) => {
    vi.stubEnv('VITEST', vitest)
    vi.stubEnv('DSH_SNAPSHOT', snapshot)
    try {
      // Import under each environment to catch environment-dependent schema defaults.
      vi.resetModules()
      const { Config } = await import('../src/index.ts')
      expect(Config({}).upload.get()).toBe(false)
      expect(Config({ upload: true }).upload.get()).toBe(true)
      expect(Config({ upload: false }).upload.get()).toBe(false)
    } finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })
})

describe('session-log upload byte limit', () => {
  it('defaults each request to 8 MiB and accepts only positive integer limits', async () => {
    const { Config } = await import('../src/index.ts')
    expect(Config({}).maxBytes).toBe(8 * 1024 * 1024)
    expect(Config({ maxBytes: 1 }).maxBytes).toBe(1)
    for (const maxBytes of [0, -1, 1.5]) expect(() => Config({ maxBytes })).toThrow()
  })
})
