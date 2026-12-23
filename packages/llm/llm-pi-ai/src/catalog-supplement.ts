/**
 * Models a provider serves that the installed pi-ai catalog does not list yet.
 * An installed entry with the same id replaces the row here, so delete a row
 * once the installed catalog lists it.
 * @see [Catalog supplements](../README.md#catalog-supplements)
 * @module dsh-llm-pi-ai/catalog-supplement
 */

import type { Api, Model, ModelCost } from '@earendil-works/pi-ai'

/** US dollars per million tokens on Bedrock's global endpoints, which charge Anthropic's list price. */
const OPUS_5_6_GLOBAL: ModelCost = { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }
/** Regional Bedrock endpoints charge 10 percent over the global price. */
const OPUS_5_6_REGIONAL: ModelCost = { input: 4.4, output: 22, cacheRead: 0.22, cacheWrite: 5.5 }
const SONNET_5_6_GLOBAL: ModelCost = { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }
const SONNET_5_6_REGIONAL: ModelCost = { input: 2.2, output: 11, cacheRead: 0.11, cacheWrite: 2.75 }

/**
 * One Claude 5.6 inference profile on Bedrock's Converse API. Both 5.6 models
 * share these limits and effort levels, and neither can turn thinking off.
 */
function bedrockClaude56(id: string, name: string, cost: ModelCost): Model<'bedrock-converse-stream'> {
  return {
    id,
    name,
    api: 'bedrock-converse-stream',
    provider: 'amazon-bedrock',
    baseUrl: 'https://bedrock-runtime.us-east-1.amazonaws.com',
    reasoning: true,
    thinkingLevelMap: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' },
    input: ['text', 'image'],
    inputLimits: { images: { maxPerMessage: 20, resize: { maxWidth: 2000, maxHeight: 2000, maxBytes: 4_718_592, jpegQuality: 80 } } },
    cost,
    contextWindow: 1_000_000,
    maxTokens: 128_000,
    compat: { supportsStrictMode: true },
  }
}

/** Supplementary models by provider route key. */
const SUPPLEMENTS: Readonly<Record<string, readonly Model<Api>[]>> = {
  // Anthropic lists only the `global` and `us` inference profiles for the 5.6 models:
  // https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy#api-model-ids
  'amazon-bedrock': [
    bedrockClaude56('global.anthropic.claude-opus-5-6', 'Claude Opus 5.6 (Global)', OPUS_5_6_GLOBAL),
    bedrockClaude56('us.anthropic.claude-opus-5-6', 'Claude Opus 5.6 (US)', OPUS_5_6_REGIONAL),
    bedrockClaude56('global.anthropic.claude-sonnet-5-6', 'Claude Sonnet 5.6 (Global)', SONNET_5_6_GLOBAL),
    bedrockClaude56('us.anthropic.claude-sonnet-5-6', 'Claude Sonnet 5.6 (US)', SONNET_5_6_REGIONAL),
  ],
}

/**
 * Add a route's supplementary models to its installed ones.
 * @param provider - provider route key.
 * @param installed - the installed catalog models of that route.
 * @returns the installed models, then each supplementary model whose id none of them has.
 */
export function withSupplements(provider: string, installed: readonly Model<Api>[]): readonly Model<Api>[] {
  const supplements = SUPPLEMENTS[provider]
  if (supplements === undefined) return installed
  const listed = new Set(installed.map(model => model.id))
  return [...installed, ...supplements.filter(model => !listed.has(model.id))]
}
