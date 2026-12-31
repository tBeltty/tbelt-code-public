/** Shared projection of the live LLM registry into the browser model catalog. */

import type {} from '@deepseek-ai/dsh-auxiliary-model'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type { Context } from '@deepseek-ai/cordis'
import type {
  ModelCatalog,
  ModelReasoning,
} from './types.ts'

/**
 * Build the browser model catalog without requiring a Session.
 * @param ctx - Host context carrying the live LLM registry.
 * @returns the catalog with non-empty provider groups, isolated failures and any active auxiliary tasks.
 */
async function buildModelCatalog(ctx: Context): Promise<ModelCatalog> {
  const defaultSelection = ctx.agentDefaultModel.currentSelection()
  const providers = ctx.llm.listProviders()
  const catalog = await Promise.all(providers.map(async (provider) => {
    try {
      const models = await ctx.llm.listModels(provider.id)
      const entries = await Promise.all(models.map(async (model) => {
        const resolved = await ctx.llm.resolveModelInfo(provider.id, model.id)
        let reasoning: ModelReasoning | undefined
        if (resolved.reasoning !== undefined) {
          reasoning = {
            efforts: resolved.reasoning.efforts.map(effort => ({
              id: effort.id,
              name: effort.name,
              ...(effort.description === undefined ? {} : { description: effort.description }),
            })),
            ...(resolved.reasoning.defaultEffort === undefined
              ? {}
              : { defaultEffort: resolved.reasoning.defaultEffort }),
          }
        }
        return {
          id: model.id,
          name: model.name,
          ...(model.description === undefined ? {} : { description: model.description }),
          ...(reasoning === undefined ? {} : { reasoning }),
          ...(resolved.pricing === undefined ? {} : { pricing: { ...resolved.pricing } }),
          ...(model.badge === undefined ? {} : { badge: model.badge }),
        }
      }))
      return {
        kind: 'group' as const,
        group: { id: provider.id, name: provider.name, models: entries },
      }
    } catch (error) {
      return {
        kind: 'failure' as const,
        failure: {
          id: provider.id,
          name: provider.name,
          message: error instanceof Error ? error.message : String(error),
        },
      }
    }
  }))
  const groups = catalog.flatMap(item => item.kind === 'group' ? [item.group] : [])
    .filter(group => group.models.length > 0)
  const auxiliary = ctx.get('auxiliaryModel')
  return {
    ...auxiliary === undefined ? {} : {
      auxiliarySlots: auxiliary.list(),
      auxiliaryAutomatic: auxiliary.previewAutomatic(new Map(catalog.map(item => item.kind === 'group'
        ? [item.group.id, item.group.models]
        : [item.failure.id, null]))),
    },
    default: { ...defaultSelection },
    routableProviders: groups.map(group => group.id),
    groups,
    failures: catalog.flatMap(item => item.kind === 'failure' ? [item.failure] : []),
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host model catalog and default-selection commands. */
    modelController: ModelController
  }
}

/** Global model selection API over the LLM registry and the configured Agent default. */
export class ModelController extends TypertRemoteService {
  static inject = ['llm', 'agentDefaultModel']

  /** @param ctx - Host context containing the model and configuration services. */
  constructor(ctx: Context) {
    super(ctx, 'modelController', { namespace: 'models' })
  }

  /**
   * Describe every currently routable model for Host-generation selectors.
   * @returns the deployment default, routable provider IDs, models and failures by provider,
   * and active auxiliary tasks when the auxiliary model service is available.
   */
  @Remote
  catalog(): Promise<ModelCatalog> {
    return buildModelCatalog(this.ctx)
  }
}
