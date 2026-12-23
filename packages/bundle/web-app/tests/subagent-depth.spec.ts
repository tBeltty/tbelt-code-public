/** Every delegation tool that a shipped agent preset offers accepts a call from a top-level agent. */
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { expect, it } from 'vitest'

interface PresetRow {
  id: string
  name: string
  config?: { toolName?: string; maxDepth?: number | 'provider-managed' }
}

const directory = fileURLToPath(new URL('../presets/', import.meta.url))

/** Delegation rows of one preset patch file. */
function delegationRows(file: string): PresetRow[] {
  return loadOverlayPatches(file, `${directory}${file}`)
    .flatMap(patch => patch.insert ?? [])
    .flatMap(row => (row.config as { plugins?: PresetRow[] } | undefined)?.plugins ?? [])
    .filter(row => row.name === '@deepseek-ai/dsh-tool-subagent')
}

it('offers no delegation tool whose depth cap refuses every call', () => {
  const rows = readdirSync(directory).filter(file => file.endsWith('.patch.yml')).flatMap(delegationRows)
  expect(rows.map(row => row.config?.toolName)).toContain('subagent_inspector')
  // A cap of 0 forbids delegation, so its tool would answer DEPTH_EXCEEDED even to a top-level agent.
  expect(rows.filter(row => row.config?.maxDepth === 0)).toEqual([])
})
