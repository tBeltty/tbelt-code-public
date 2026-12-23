/** Which skills a lookup finds when the user's home directory is the project root. */

import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as nodePath from 'node:path'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import { scanSkillRoots, type SkillDiscoveryFiles } from '../src/discover.ts'
import * as SkillFileSystem from '../src/index.ts'

async function writeSkill(root: string, name: string): Promise<void> {
  await mkdir(join(root, name), { recursive: true })
  await writeFile(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${name}\n---\n\nBody.\n`)
}

function useHome(home: string): void {
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
}

/** Names and sources of the skills one lookup from `cwd` finds. */
async function listed(cwd: string, named: { agentsHome?: string; claudeHome?: string } = {}): Promise<string[]> {
  const ctx = new Context()
  try {
    await ctx.plugin(SkillRegistry)
    await ctx.plugin(SkillFileSystem, { watch: false, ...named })
    return (await ctx.skills.list({ cwd })).map(skill => `${skill.source} ${skill.name}`)
  } finally {
    await ctx.fiber.dispose()
  }
}

/** Directories under the home where other agent tools keep the skills of their user. */
const OTHER_TOOLS = ['.agents', '.claude', '.codex', '.config/opencode', '.copilot', '.cursor', '.gemini', '.kimi-code', '.qwen', '.zcode']

let base: string
let home: string
let project: string

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'dsh-skill-home-project-')))
  home = join(base, 'home')
  project = join(home, 'work', 'app')
  useHome(home)
  for (const name of ['DSH_HOME', 'DSH_AGENTS_HOME', 'DSH_CLAUDE_HOME', 'DSH_BUNDLED_SKILL_DIR']) vi.stubEnv(name, undefined)
  for (const directory of OTHER_TOOLS) await writeSkill(join(home, directory, 'skills'), `other-${directory.replace(/\W+/gu, '')}`)
  await writeSkill(join(home, '.dsh/agents/skills'), 'own')
  await writeSkill(join(project, '.agents/skills'), 'of-project')
  await writeSkill(join(project, '.claude/skills'), 'of-project-claude')
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(base, { recursive: true, force: true })
})

describe('skills of a project rooted at the home directory', () => {
  it('leaves out the skills of other tools when the working directory is the home directory', async () => {
    expect(await listed(home)).toEqual(['user-agents own'])
  })

  it('leaves out the skills of other tools when only the home directory holds .git', async () => {
    await mkdir(join(home, '.git'))
    expect(await listed(project)).toEqual(['user-agents own'])
  })

  it('recognizes the home directory through a link', async () => {
    const linked = join(base, 'linked-home')
    await symlink(home, linked, 'junction')
    expect(await listed(linked)).toEqual(['user-agents own'])
    useHome(linked)
    expect(await listed(home)).toEqual(['user-agents own'])
  })

  it('keeps the skills of a project below the home directory', async () => {
    expect(await listed(project)).toEqual(['project-agents of-project', 'project-claude of-project-claude', 'user-agents own'])
    await mkdir(join(home, '.git'))
    await mkdir(join(project, '.git'))
    expect(await listed(project)).toEqual(['project-agents of-project', 'project-claude of-project-claude', 'user-agents own'])
  })

  it('reads ~/.agents/skills alone when DSH_AGENTS_HOME or agentsHome names ~/.agents', async () => {
    expect(await listed(home, { agentsHome: join(home, '.agents') })).toEqual(['project-agents other-agents'])
    vi.stubEnv('DSH_AGENTS_HOME', '~/.agents')
    expect(await listed(home)).toEqual(['project-agents other-agents'])
  })

  it('reads ~/.claude/skills and no other tool when DSH_CLAUDE_HOME or claudeHome names ~/.claude', async () => {
    expect(await listed(home, { claudeHome: join(home, '.claude') })).toEqual(['project-claude other-claude', 'user-agents own'])
    vi.stubEnv('DSH_CLAUDE_HOME', join(home, '.claude'))
    expect(await listed(home)).toEqual(['project-claude other-claude', 'user-agents own'])
  })

  it('leaves both out when the settings name other directories', async () => {
    vi.stubEnv('DSH_AGENTS_HOME', join(home, '.dsh/agents'))
    vi.stubEnv('DSH_CLAUDE_HOME', join(base, 'claude'))
    expect(await listed(home)).toEqual(['user-agents own'])
  })

  it('compares the spelling of directories that the filesystem service refuses', async () => {
    const refuse = (): Promise<never> => Promise.reject(new Error('outside the workspace'))
    const files: SkillDiscoveryFiles = {
      resolve: refuse, processPath: () => '', stat: refuse, listDir: refuse, readText: refuse,
    }
    const sources = async (projectCwd: string) => (await scanSkillRoots(
      { projectCwd, home, resolveOnly: true }, { files, path: nodePath, cwd: base },
    )).roots.map(root => root.source)
    expect(await sources(home)).toEqual(['project-dsh'])
    expect(await sources(project)).toEqual(['project-dsh', 'project-agents', 'project-claude'])
  })
})
