/** Model Remote catalog projection. */
import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { AuxiliaryModel } from '@deepseek-ai/dsh-auxiliary-model'
import { brandString } from '@deepseek-ai/dsh-brand'
import LlmRuntime, { LlmAdapter, type ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type {
  GenerateOptions, LlmModelInfo, LlmModelReasoningInfo, LlmProviderInfo, LlmResolvedModelInfo, StreamChunk,
} from '@deepseek-ai/dsh-llm'
import { ModelController } from '../src/models.ts'
import type { ModelCatalogSelection } from '../src/types.ts'

class CatalogAdapter extends LlmAdapter {
  constructor(
    private readonly name: string,
    private readonly models: readonly LlmModelInfo[] | Error,
    private readonly reasoning?: LlmModelReasoningInfo,
    private readonly exactError?: Error,
  ) {
    super()
  }

  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: this.name }
  }

  override listModels(): Promise<readonly LlmModelInfo[]> {
    return this.models instanceof Error ? Promise.reject(this.models) : Promise.resolve(this.models)
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    if (this.exactError !== undefined) return Promise.reject(this.exactError)
    return Promise.resolve({
      provider, id: model, name: model,
      ...this.reasoning === undefined ? {} : { reasoning: this.reasoning },
    })
  }

  override async *stream(_options: GenerateOptions): AsyncIterable<StreamChunk> {
    // Catalog tests never enter provider streaming.
  }
}

const REASONING: LlmModelReasoningInfo = {
  efforts: [
    { id: brandString<ReasoningEffortId>('off'), name: 'Off' },
    { id: brandString<ReasoningEffortId>('high'), name: 'High' },
    { id: brandString<ReasoningEffortId>('max'), name: 'Max' },
  ],
  defaultEffort: brandString<ReasoningEffortId>('high'),
}

/**
 * Mount the model controller over the real LLM registry and an in-memory default.
 * @returns the context and its controller.
 */
async function boot() {
  const ctx = new Context()
  const selection: ModelCatalogSelection = { provider: 'deepseek-official', model: 'deepseek-chat' }
  await ctx.plugin(LlmRuntime)
  ctx.provide('agentDefaultModel', { currentSelection: () => selection } as never)
  await ctx.plugin(ModelController)
  return { ctx, models: ctx.modelController }
}

describe('models catalog', () => {
  it('lists active auxiliary tasks only while the optional service is available', async () => {
    const { ctx, models } = await boot()
    try {
      expect(await models.catalog()).not.toHaveProperty('auxiliarySlots')
      const task = { id: 'title', label: 'Title', defaultModel: 'auxiliary', defaultEffort: 'lowest' } as const
      AuxiliaryModel.bindSlot(ctx, task)
      await ctx.plugin(AuxiliaryModel)
      await ctx.fiber.await()
      expect((await models.catalog()).auxiliarySlots).toEqual([{ ...task, settingsNs: 'auxiliary-model-title' }])
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('previews the configured order from the same catalog without retrying failed providers', async () => {
    const { ctx, models } = await boot()
    try {
      const target = { provider: 'custom', model: 'light' }
      await ctx.plugin(AuxiliaryModel, { candidates: [{ provider: 'primary', model: 'first' }, target] })
      expect((await models.catalog()).auxiliaryAutomatic).toBe('primary')
      const adapter = new CatalogAdapter('Custom', [{ provider: target.provider, id: target.model, name: 'Light' }])
      const reads = vi.spyOn(adapter, 'listModels')
      ctx.llm.registerAdapter([target.provider], adapter)
      expect((await models.catalog()).auxiliaryAutomatic).toEqual(target)
      expect(reads).toHaveBeenCalledOnce()
      ctx.llm.registerAdapter(['primary'], new CatalogAdapter('Primary', new Error('offline')))
      expect((await models.catalog()).auxiliaryAutomatic).toBeNull()
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it('groups successful providers and isolates provider failures', async () => {
    const { ctx, models } = await boot()
    ctx.llm.registerAdapter(['deepseek-official'], new CatalogAdapter('DeepSeek', [
      { provider: 'deepseek-official', id: 'deepseek-chat', name: 'DeepSeek Chat' },
      { provider: 'deepseek-official', id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', description: 'Reasoning model' },
    ], REASONING))
    ctx.llm.registerAdapter(['broken'], new CatalogAdapter('Broken Provider', new Error('catalog offline')))
    ctx.llm.registerAdapter(['metadata-broken'], new CatalogAdapter('Metadata Broken', [
      { provider: 'metadata-broken', id: 'listed', name: 'Listed' },
    ], undefined, new Error('reasoning metadata offline')))
    ctx.llm.registerAdapter(['empty'], new CatalogAdapter('Empty Provider', []))
    ctx.llm.registerAdapter(['duplicate'], new CatalogAdapter('Duplicate Provider', [
      { provider: 'duplicate', id: 'same', name: 'Same' },
      { provider: 'duplicate', id: 'same', name: 'Same Again' },
    ]))
    try {
      expect(await models.catalog()).toEqual({
        default: { provider: 'deepseek-official', model: 'deepseek-chat' },
        routableProviders: ['deepseek-official'],
        groups: [{
          id: 'deepseek-official',
          name: 'DeepSeek',
          models: [
            { id: 'deepseek-chat', name: 'DeepSeek Chat', reasoning: REASONING },
            { id: 'deepseek-reasoner', name: 'DeepSeek Reasoner', description: 'Reasoning model', reasoning: REASONING },
          ],
        }],
        failures: [
          { id: 'broken', name: 'Broken Provider', message: 'catalog offline' },
          { id: 'metadata-broken', name: 'Metadata Broken', message: 'reasoning metadata offline' },
          {
            id: 'duplicate',
            name: 'Duplicate Provider',
            message: 'adapter returned invalid or duplicate model metadata for provider "duplicate"',
          },
        ],
      })
    } finally { await ctx.fiber.dispose() }
  })

  it('preserves optional catalog metadata and string provider failures', async () => {
    const { ctx, models } = await boot()
    ctx.llm.registerAdapter(['plain'], new CatalogAdapter('Plain', [
      { provider: 'plain', id: 'plain-model', name: 'Plain Model' },
      { provider: 'plain', id: 'badged-model', name: 'Badged Model', badge: { text: { en: 'New', zh: '新' }, tone: 'info' } },
    ]))
    ctx.llm.registerAdapter(['described-reasoning'], new CatalogAdapter('Described Reasoning', [
      { provider: 'described-reasoning', id: 'reasoning-model', name: 'Reasoning Model' },
    ], {
      efforts: [{ id: brandString<ReasoningEffortId>('high'), name: 'High', description: 'More thinking' }],
    }))
    ctx.llm.registerAdapter(['priced'], new class extends CatalogAdapter {
      override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
        return Promise.resolve({ provider, id: model, name: model, pricing: { input: 0.25, output: 1.25, cacheRead: 0.025 } })
      }
    }('Priced', [{ provider: 'priced', id: 'priced-model', name: 'Priced Model' }]))
    ctx.llm.registerAdapter(['string-failure'], new class extends CatalogAdapter {
      override listModels(): Promise<readonly LlmModelInfo[]> {
        // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- non-Error provider normalization is the scenario.
        return Promise.reject('string catalog failure')
      }
    }('String Failure', []))
    try {
      const catalog = await models.catalog()
      expect(catalog.groups).toEqual([
        { id: 'plain', name: 'Plain', models: [
          { id: 'plain-model', name: 'Plain Model' },
          { id: 'badged-model', name: 'Badged Model', badge: { text: { en: 'New', zh: '新' }, tone: 'info' } },
        ] },
        {
          id: 'described-reasoning',
          name: 'Described Reasoning',
          models: [{
            id: 'reasoning-model',
            name: 'Reasoning Model',
            reasoning: { efforts: [{ id: 'high', name: 'High', description: 'More thinking' }] },
          }],
        },
        {
          id: 'priced',
          name: 'Priced',
          models: [{ id: 'priced-model', name: 'Priced Model', pricing: { input: 0.25, output: 1.25, cacheRead: 0.025 } }],
        },
      ])
      expect(catalog.failures).toEqual([
        { id: 'string-failure', name: 'String Failure', message: 'string catalog failure' },
      ])
    } finally { await ctx.fiber.dispose() }
  })
})
