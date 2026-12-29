import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../src/client/skeleton/${name}`, import.meta.url)), 'utf8')

const home = read('HomeComposer.module.css')
const card = read('ComposerCard.module.css')
const inputBar = read('InputBar.module.css')

/** Return the body of the rule with this exact selector. */
function rule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css)
  expect(match, `missing ${selector} rule`).not.toBeNull()
  return match?.[1] ?? ''
}

describe('home composer styles', () => {
  it('leaves below the message box what the docked statistics row and bottom pad take', () => {
    // 6px outer box + 24px ground = 4px dock pad + 22px reading + 4px bar pad.
    expect(rule(home, '.frame')).toMatch(/padding:\s*0 6px 6px;/)
    expect(rule(home, '.stack')).toContain('padding-bottom: calc(24px + var(--dsh-content-font-delta-secondary, 0px))')
    expect(rule(inputBar, '.dock')).toMatch(/padding-top:\s*4px;/)
    expect(rule(inputBar, '.root:not(.hero) > .dock')).toContain('calc(22px + var(--dsh-content-font-delta-secondary, 0px))')
    expect(rule(inputBar, '.root')).toMatch(/padding:\s*0 var\(--dsh-composer-side-clearance\) 4px;/)
  })

  it('gives the outer box the message box width plus its own sides', () => {
    expect(rule(home, '.frame')).toContain('max-width: calc(var(--dsh-composer-card-max-width) + 12px)')
    expect(rule(home, '.stack')).toContain('--dsh-home-frame-inset: calc(2 * var(--dsh-composer-side-clearance) - 12px)')
  })

  it('starts the home text area at the docked height', () => {
    const docked = /min-height:\s*(\d+px);/.exec(rule(inputBar, '.input'))?.[1]
    expect(rule(card, '.home [data-composer-input]')).toContain(`min-height: ${String(docked)};`)
  })
})
