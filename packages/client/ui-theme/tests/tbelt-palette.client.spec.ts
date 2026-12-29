/** The tBelt Code palette: both themes define the same source tokens, text stays readable, and the macOS sidebar is solid. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bootThemeInjections } from '../src/boot-theme.ts'
import { parseRules, varReferences } from './stylesheet-scan.ts'

const read = (name: string): string => readFileSync(resolve(import.meta.dirname, '../src/styles', name), 'utf8')
const palette = parseRules(read('tbelt-palette.css'))
/** Both sheets in import order, so a later equal selector wins as it does in the page. */
const cascade = [...parseRules(read('design-platform.css')), ...palette]

const LIGHT = 'body:not([data-ds-dark-theme])'
const DARK = 'body[data-ds-dark-theme]'
const MAC = "html[data-platform='darwin'] "
const THEMES = [['light', LIGHT], ['dark', DARK]] as const

/** Variables a page computes under one theme: each selector outranks the ones before it. */
function variables(theme: string, mac = false): Map<string, string> {
  const selectors = ['body', theme, ...mac ? [`${MAC}body`, `${MAC}${theme}`] : []]
  return new Map(selectors.flatMap(selector => cascade
    .filter(rule => rule.selectors.includes(selector)).flatMap(rule => rule.declarations)))
}

/** Follow whole-value `var()` references to the literal they end in. */
function literal(values: Map<string, string>, name: string): string {
  const value = values.get(name)
  if (value === undefined) throw new Error(`Undefined variable ${name}`)
  const [reference] = varReferences(value)
  return reference === undefined ? value : literal(values, reference)
}

function luminance(hex: string): number {
  const channels = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(hex)
  if (channels === null) throw new Error(`Not an opaque hex color: ${hex}`)
  const [red, green, blue] = channels.slice(1).map((channel) => {
    const value = Number.parseInt(channel, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return red * 0.2126 + green * 0.7152 + blue * 0.0722
}

function contrast(first: string, second: string): number {
  const [dark, light] = [luminance(first), luminance(second)].toSorted((a, b) => a - b) as [number, number]
  return (light + 0.05) / (dark + 0.05)
}

describe('tBelt Code palette', () => {
  it('defines the same source tokens in both themes', () => {
    const names = (selector: string): string[] => palette.filter(rule => rule.selectors.includes(selector))
      .flatMap(rule => rule.declarations).map(([name]) => name).filter(name => name.startsWith('--tbelt-')).toSorted()
    expect(names(LIGHT).length).toBeGreaterThan(0)
    expect(names(DARK)).toEqual(names(LIGHT))
  })

  it.each(THEMES)('paints the %s canvas before the sheets load with the palette base', (theme, selector) => {
    const [head] = bootThemeInjections(theme)
    if (head?.kind !== 'style') throw new Error('theme head bootstrap row is not a style')
    expect(head.text).toContain(`body{background-color:${literal(variables(selector), '--dsw-alias-bg-base')};`)
  })

  it.each(THEMES)('keeps %s text at 4.5:1 on every surface it sits on', (_theme, selector) => {
    const values = variables(selector)
    for (const surface of ['--dsw-alias-bg-base', '--dsw-specific-sidebar-fill', '--dsw-specific-sidebar-nav-item-active',
      '--dsw-specific-input-major', '--dsw-specific-bubble', '--dsw-alias-markdown-code-block', '--tbelt-bg-composer-frame', '--tbelt-bg-control']) {
      for (const label of ['primary', 'secondary', 'tertiary', 'caption']) {
        const text = `--dsw-alias-label-${label}`
        expect(contrast(literal(values, text), literal(values, surface)), `${text} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it.each(THEMES)('keeps %s syntax colors at 4.5:1 on the code block and its banner', (theme, selector) => {
    const code = [...parseRules(read('shiki.css')), ...parseRules(read('tbelt-code.css'))]
    const tokens = new Map([':root', ...theme === 'dark' ? [DARK] : []].flatMap(match => code
      .filter(rule => rule.selectors.includes(match)).flatMap(rule => rule.declarations)))
    const values = variables(selector)
    const names = [...tokens.keys()].filter(name => name.startsWith('--shiki-token-'))
    expect(names.length).toBeGreaterThan(0)
    for (const surface of ['--dsw-alias-markdown-code-block', '--dsw-alias-markdown-code-block-banner']) {
      for (const name of names) {
        expect(contrast(literal(tokens, name), literal(values, surface)), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it.each(THEMES)('fills the macOS sidebar with the solid %s color of the other platforms', (_theme, selector) => {
    const values = variables(selector, true)
    expect(literal(values, '--dsw-specific-sidebar-tint')).toBe(literal(variables(selector), '--dsw-specific-sidebar-fill'))
    for (const wash of ['top', 'top-clear', 'bottom', 'bottom-clear']) {
      expect(literal(values, `--dsw-specific-sidebar-wash-${wash}`)).toBe('transparent')
    }
  })
})
