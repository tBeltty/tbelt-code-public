/** Tool-group declarations and their validation. */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** The model-facing tool that enables one group. */
export const ENABLE_TOOLS = 'enable_tools'

/** One named group of tools that starts disabled. */
export interface ToolGroup {
  /** Group name the model passes to `enable_tools`; unique within the plugin. */
  name: string
  /** One line telling the model when the group is worth enabling; shown in the system prompt. */
  description: string
  /** Names of registered tools the group enables; a tool belongs to at most one group. */
  tools: string[]
}

/** A tool-group declaration the plugin cannot apply. */
export class ToolGroupsConfigError extends HarnessError {
  /** @param message - the invalid declaration and the rule it breaks. */
  constructor(message: string) {
    super(message, 'TOOL_GROUPS_INVALID_CONFIG')
    this.name = 'ToolGroupsConfigError'
  }
}

/**
 * Reject group declarations that would hide the wrong tools or leave the model without a way to
 * ask for them.
 * @param config - raw plugin configuration.
 * @returns the validated groups.
 * @throws when there are no groups, a name or description is blank, a name repeats, a group has no
 * tools, a tool sits in two groups, or a group names `enable_tools` itself.
 */
export function resolveGroups(config: { readonly groups: readonly ToolGroup[] }): readonly ToolGroup[] {
  if (config.groups.length === 0) throw new ToolGroupsConfigError('tool-groups: `groups` must name at least one group')
  const groupNames = new Set<string>()
  const owners = new Map<string, string>()
  for (const group of config.groups) {
    if (group.name.trim() === '') throw new ToolGroupsConfigError('tool-groups: a group needs a non-empty `name`')
    if (group.description.trim() === '') throw new ToolGroupsConfigError(`tool-groups: group "${group.name}" needs a non-empty \`description\``)
    if (groupNames.has(group.name)) throw new ToolGroupsConfigError(`tool-groups: group "${group.name}" is declared twice`)
    groupNames.add(group.name)
    if (group.tools.length === 0) throw new ToolGroupsConfigError(`tool-groups: group "${group.name}" needs at least one tool`)
    for (const tool of group.tools) {
      if (tool === ENABLE_TOOLS) throw new ToolGroupsConfigError(`tool-groups: group "${group.name}" cannot contain ${ENABLE_TOOLS}`)
      const owner = owners.get(tool)
      if (owner !== undefined) throw new ToolGroupsConfigError(`tool-groups: tool "${tool}" is in both "${owner}" and "${group.name}"`)
      owners.set(tool, group.name)
    }
  }
  return config.groups
}
