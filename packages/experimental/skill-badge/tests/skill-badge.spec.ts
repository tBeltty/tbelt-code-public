import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import * as SkillBadge from '@deepseek-ai/dsh-skill-badge'

describe('dsh-skill-badge', () => {
  it('registers and disposes the bundled badge skill', async () => {
    const ctx = new Context()
    await ctx.plugin(SkillRegistry)
    const fiber = await ctx.plugin(SkillBadge)
    const resourcePath = fileURLToPath(new URL('../assets/', import.meta.url))

    expect(await ctx.skills.list()).toEqual([{
      name: 'dsh-badge',
      description: 'Add the official “powered by tBelt Code” badge to documents, pull requests, merge requests, and other content produced with tBelt Code. Use whenever creating a pull request or merge request. Also use when the user asks for a tBelt Code badge, powered-by attribution, or a reusable badge asset or snippet.',
      invocation: { modelInvocable: true, userInvocable: true },
      provider: 'dsh-badge',
      source: 'bundled',
      resourceBase: { kind: 'directory', path: resourcePath },
    }])
    const loaded = await ctx.skills.get('dsh-badge')
    expect(loaded?.content).toContain('Preserve the badge\'s 159×20 dimensions')
    expect(loaded?.resourceBase).toEqual({ kind: 'directory', path: resourcePath })

    await fiber.dispose()
    expect(await ctx.skills.list()).toEqual([])
  })

  it('presents the component as tBelt Code with the bundle tag artwork in every locale', async () => {
    expect(JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))).toMatchObject({
      icon: './icon.svg',
      exports: { './locale/*.json': './locale/*.json' },
    })
    const titles = { en: 'tBelt Code', es: 'tBelt Code', el: 'tBelt Code', fr: 'tBelt Code' }
    for (const [language, title] of Object.entries(titles)) {
      expect(JSON.parse(await readFile(new URL(`../locale/${language}.json`, import.meta.url), 'utf8')))
        .toMatchObject({ meta: { title } })
    }
    expect(await readFile(new URL('../icon.svg', import.meta.url), 'utf8'))
      .toBe(await readFile(new URL('../../badge-skill-bundle/icon.svg', import.meta.url), 'utf8'))
  })

  it.each([
    ['powered-by-tbelt-code.png', '029d38f96201d0ae5f8903e932f85e1651520f00f18703752404bbb2a65299d6'],
    ['powered-by-tbelt-code-dark.png', '7adeb62691be5b4bac18945428b62c2d4b5f71c86486e3d92fe95804f2f6f285'],
  ])('ships the official 954×120 %s unchanged', async (file, sha256) => {
    const image = await readFile(new URL(`../assets/${file}`, import.meta.url))
    expect(image.readUInt32BE(16)).toBe(954)
    expect(image.readUInt32BE(20)).toBe(120)
    expect(createHash('sha256').update(image).digest('hex')).toBe(sha256)
  })

  it('points the snippets at the images that the site publishes', async () => {
    const body = await readFile(new URL('../assets/dsh-badge.md', import.meta.url), 'utf8')
    for (const file of ['powered-by-tbelt-code.svg', 'powered-by-tbelt-code-dark.svg']) {
      expect(body).toContain(`https://code.tbelt.online/assets/${file}`)
      expect(await readFile(new URL(`../../../../site/public/assets/${file}`, import.meta.url), 'utf8'))
        .toContain('width="159" height="20"')
    }
  })
})
