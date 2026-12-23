/** User skills each shipped profile gives its agents, from the skill provider rows that the profile composes. */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { composeEntries, loadProfile } from '@deepseek-ai/dsh-app-boot'
import { PROFILE_TEMPLATES } from '@deepseek-ai/dsh-official-bundles'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import * as SkillFileSystem from '@deepseek-ai/dsh-skill-filesystem'

const installAnchor = fileURLToPath(new URL('../package.json', import.meta.url))
/** Profiles that mount no skill provider: one serves MCP to another harness, the other is the explicit minimal kernel. */
const WITHOUT_SKILLS = ['cua-mcp', 'sdk-minimal']

interface ProviderRow { name: string; disabled?: unknown; config?: Record<string, unknown> }

/** Every enabled skill provider row, including the ones nested in agent presets and groups. */
function providerRows(value: unknown): ProviderRow[] {
  if (Array.isArray(value)) return value.flatMap(providerRows)
  if (typeof value !== 'object' || value === null) return []
  const row = value as Partial<ProviderRow>
  if (row.disabled === true) return []
  if (row.name === '@deepseek-ai/dsh-skill-filesystem') return [{ ...row, name: row.name }]
  return Object.values(value).flatMap(providerRows)
}

/** The provider rows of one shipped profile. */
function profileRows(name: string): ProviderRow[] {
  const profile = loadProfile('dsh', name, installAnchor, join(home, 'profiles-home'))
  return providerRows(composeEntries([...profile.layers.map(layer => layer.patches), profile.patches]))
}

/** Names of the user skills one row finds. The product's own packaged directories are left out. */
async function userSkills(row: ProviderRow): Promise<string[]> {
  const { customSkillDirs: _packaged, ...config } = row.config ?? {}
  const ctx = new Context()
  try {
    await ctx.plugin(SkillRegistry)
    await ctx.plugin(SkillFileSystem, { ...config, watch: false })
    return (await ctx.skills.list()).map(skill => skill.name)
  } finally {
    await ctx.fiber.dispose()
  }
}

async function writeSkill(root: string, name: string): Promise<void> {
  await mkdir(join(root, name), { recursive: true })
  await writeFile(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${name}\n---\n\nBody.\n`)
}

let home: string

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'dsh-personal-skills-'))
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  for (const name of ['DSH_HOME', 'DSH_AGENTS_HOME', 'DSH_CLAUDE_HOME', 'DSH_BUNDLED_SKILL_DIR']) vi.stubEnv(name, undefined)
  await writeSkill(join(home, '.agents/skills'), 'shared-with-other-tools')
  await writeSkill(join(home, '.dsh/skills'), 'own')
  await writeSkill(join(home, '.dsh/agents/skills'), 'own-agents')
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

describe('user skills of the shipped profiles', () => {
  it.for(Object.keys(PROFILE_TEMPLATES).filter(name => !WITHOUT_SKILLS.includes(name)))('%s lists the skills under ~/.dsh and none from ~/.agents', async (name) => {
    const rows = profileRows(name)
    expect(rows.length).toBeGreaterThan(0)
    for (const row of rows) expect(await userSkills(row)).toEqual(['own', 'own-agents'])
  })

  it.for(WITHOUT_SKILLS)('%s mounts no skill provider', (name) => {
    expect(profileRows(name)).toEqual([])
  })

  it('reads another directory when DSH_AGENTS_HOME names it', async () => {
    vi.stubEnv('DSH_AGENTS_HOME', join(home, '.agents'))
    for (const row of profileRows('headless')) expect(await userSkills(row)).toEqual(['own', 'shared-with-other-tools'])
  })
})
