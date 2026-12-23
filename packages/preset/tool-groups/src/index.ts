/**
 * Keeps named groups of tools out of the model request until the model asks for them with
 * `enable_tools`. Every group member is a normal registered tool; this plugin masks the members per
 * agent with `tools.restrict()` when the agent is created and lifts the mask for one group per
 * enable call. The loop then logs the new tools as a tool-addition on its next step. A resumed or
 * forked session keeps a group on when any of its tools is in the logged request header. Named
 * exports preserve loader injection metadata.
 * @module @deepseek-ai/dsh-tool-groups
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
// Type-only: resolves the `agent/created` event declaration.
import type {} from '@deepseek-ai/dsh-agent'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { defineTool, ToolContextUnavailableError } from '@deepseek-ai/dsh-tools'
import { ENABLE_TOOLS, resolveGroups, type ToolGroup } from './groups.ts'

export type { ToolGroup } from './groups.ts'

export const name = 'tool-groups'
export const inject = ['tools', 'systemPrompt']

/** Deployment-owned tool groups. */
export interface Config {
  /** The groups, in the order the system prompt lists them. */
  groups: ToolGroup[]
}

/** Schemastery configuration for the tool-group plugin. */
export const Config: z<Config> = z.object({
  groups: z.array(z.object({
    name: z.string().required(),
    description: z.string().required(),
    tools: z.array(z.string()).required(),
  })).required(),
})

/** One group as an agent resolves it when created. */
interface AgentGroup {
  /** The group's declaration. */
  readonly group: ToolGroup
  /** Group tools registered for the agent, in declared order. */
  readonly tools: readonly string[]
  /** Lifts the group's mask; absent once the group is enabled. */
  lift?: () => void
}

/**
 * Register `enable_tools`, the group list prompt section, and the per-agent masks.
 * @param ctx - preset-scope context carrying the tool and system-prompt registries.
 * @param config - the deployment's tool groups.
 */
export function apply(ctx: Context, config: Config): void {
  const groups = resolveGroups(config)
  /** The groups with at least one registered tool, per agent. */
  const resolved = new WeakMap<object, Map<string, AgentGroup>>()

  ctx.on('agent/created', ({ agent }) => {
    const logged = new Set(agent.session.requestHeader()?.tools?.map(tool => tool.name))
    const entries = new Map<string, AgentGroup>()
    for (const group of groups) {
      const tools = group.tools.filter(tool => ctx.tools.get(tool, agent) !== undefined)
      if (tools.length === 0) continue
      // A group any of whose tools the last logged request carried was enabled before the resume or fork.
      const enabled = tools.some(tool => logged.has(tool))
      entries.set(group.name, enabled
        ? { group, tools }
        : { group, tools, lift: agent.ctx.tools.restrict({ deny: tools }) })
    }
    resolved.set(agent, entries)
  })

  ctx.systemPrompt.section({
    name: 'tool-groups',
    order: ctx.systemPrompt.getSectionOrder('TOOL_GROUPS'),
    text: ({ scope }) => {
      const entries = scope === undefined ? undefined : resolved.get(scope)
      if (entries === undefined || entries.size === 0) return ''
      return [
        `More tools are off until you call ${ENABLE_TOOLS} with a group name. A group stays on for the rest of the session.`,
        ...[...entries.values()].map(({ group }) => `- ${group.name}: ${group.description}`),
      ].join('\n')
    },
  })

  ctx.tools.register(defineTool({
    name: ENABLE_TOOLS,
    description: 'Turn on a group of tools listed in the system prompt. Its tools are available from your next step.',
    parameters: {
      group: {
        type: 'string',
        required: true,
        enum: groups.map(group => group.name),
        description: 'The group to turn on.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          group: { type: 'string', required: true },
          tools: { type: 'array', required: true, items: { type: 'string' } },
          alreadyEnabled: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: value.alreadyEnabled
          ? `${value.group} is already enabled: ${value.tools.join(', ')}.`
          : `Enabled ${value.group}: ${value.tools.join(', ')}. Use them from your next step.`,
      }],
    },
    execute(args, exec) {
      const agent = exec.agent
      if (agent === undefined) throw new ToolContextUnavailableError(`${ENABLE_TOOLS} requires a calling agent`)
      const entry = resolved.get(agent)?.get(args.group)
      if (entry === undefined) throw new HarnessError(`group "${args.group}" has no tools in this mode`, 'INVALID_ARGS')
      const alreadyEnabled = entry.lift === undefined
      entry.lift?.()
      delete entry.lift
      return Promise.resolve({ group: args.group, tools: [...entry.tools], alreadyEnabled })
    },
    presentCall: args => ({ card: 'generic', title: `Enable ${args.group} tools`, kind: 'other', rawInput: args }),
  }))
}
