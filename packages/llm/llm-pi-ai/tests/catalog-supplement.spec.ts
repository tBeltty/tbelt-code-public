import { describe, expect, it } from 'vitest'
import { getBuiltinModels } from '@earendil-works/pi-ai/providers/all'
import type { Api, Model } from '@earendil-works/pi-ai'
import { withSupplements } from '../src/catalog-supplement.ts'
import { catalogModels } from '../src/catalog.ts'
import { resolveProfiles } from '../src/config.ts'
import { getSupportedThinkingLevels } from '../src/models.ts'

/** Limits, prices, and effort levels Anthropic publishes for the 5.6 models. */
const OPUS = { contextWindow: 1_000_000, maxTokens: 128_000, input: ['text', 'image'], reasoning: true }
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

function served(provider: string): readonly Model<Api>[] {
  return resolveProfiles({ [provider]: {} }).get(provider)?.piProvider?.getModels() as readonly Model<Api>[]
}

describe('Claude Opus 5.6 routes', () => {
  it.each([
    ['anthropic', 'claude-opus-5-6'],
    ['opencode', 'claude-opus-5-6'],
    ['openrouter', 'anthropic/claude-opus-5.6'],
    ['vercel-ai-gateway', 'anthropic/claude-opus-5.6'],
    ['amazon-bedrock', 'global.anthropic.claude-opus-5-6'],
  ])('serves %s/%s with the published limits and list price', (provider, id) => {
    const model = served(provider).find(candidate => candidate.id === id)
    expect(model).toMatchObject({ ...OPUS, cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 } })
    const levels = getSupportedThinkingLevels(model as Model<Api>)
    expect(levels).toEqual(expect.arrayContaining(EFFORTS))
    expect(levels).not.toContain('off')
  })
})

describe('catalog supplements', () => {
  it.each([
    ['global.anthropic.claude-opus-5-6', { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }],
    ['us.anthropic.claude-opus-5-6', { input: 4.4, output: 22, cacheRead: 0.22, cacheWrite: 5.5 }],
    ['global.anthropic.claude-sonnet-5-6', { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }],
    ['us.anthropic.claude-sonnet-5-6', { input: 2.2, output: 11, cacheRead: 0.11, cacheWrite: 2.75 }],
  ])('lists the Bedrock inference profile %s', (id, cost) => {
    const model = catalogModels('amazon-bedrock').get(id)
    expect(model).toMatchObject({ ...OPUS, id, provider: 'amazon-bedrock', api: 'bedrock-converse-stream', cost })
    expect(getSupportedThinkingLevels(model as Model<Api>)).toEqual(EFFORTS)
  })

  it('accepts modelOverrides for a supplementary model', () => {
    const profiles = resolveProfiles({
      'amazon-bedrock': { modelOverrides: { 'us.anthropic.claude-opus-5-6': { maxTokens: 32_000 } } },
    })
    const model = profiles.get('amazon-bedrock')?.piProvider?.getModels()
      .find(candidate => candidate.id === 'us.anthropic.claude-opus-5-6')
    expect(model).toMatchObject({ maxTokens: 32_000, contextWindow: 1_000_000 })
  })

  it('keeps the installed entry when the catalog lists a supplementary id', () => {
    const [template] = getBuiltinModels('amazon-bedrock') as readonly Model<Api>[]
    const installed = { ...template as Model<Api>, id: 'us.anthropic.claude-opus-5-6', name: 'Installed' }
    const merged = withSupplements('amazon-bedrock', [installed])
    expect(merged.filter(model => model.id === installed.id)).toEqual([installed])
  })

  it('leaves a route without supplements unchanged', () => {
    const installed = getBuiltinModels('anthropic') as readonly Model<Api>[]
    expect(withSupplements('anthropic', installed)).toBe(installed)
  })
})
