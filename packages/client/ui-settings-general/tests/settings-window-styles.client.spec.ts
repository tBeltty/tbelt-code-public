/** The Settings window keeps one size, gives controls one fill, and shows one view at a time when narrow. */
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const window = read('../src/client/SettingsWindow.module.css')
const root = read('../src/client/SettingsRoot.tsx')

it('defines every panel class the shell reads', () => {
  const trigger = read('../src/client/SettingsRoot.module.css')
  const names = new Set([...root.matchAll(/css\.([A-Za-z]+)/g)].map(match => match[1]!))
  for (const name of names) expect(`${window}${trigger}`).toMatch(new RegExp(`\\.${name}\\b`))
})

it('takes its height from the window and clears the strip', () => {
  expect(window).toMatch(/\.panel \{[^}]*width: 1120px;/)
  expect(window).toContain('height: min(840px, calc(100vh - 2 * max(52px, var(--dsh-frame-overlay-top, 24px))));')
})

it('gives every plugin control in the window the control fill', () => {
  expect(window).toMatch(/\.panel \{\s*--dsw-alias-bg-module-platform: var\(--tbelt-bg-control\);/)
})

it('frames the narrow window as one box below the window buttons', () => {
  const narrow = window.slice(window.indexOf('@media (max-width: 767px)'))
  expect(narrow).toContain('padding: max(9px, var(--dsh-frame-chrome-top, 0px)) 9px 9px;')
  expect(narrow).toMatch(/data-platform='darwin'\]:not\(\[data-fullscreen\]\)\) \.overlay \{\s*padding-top: 44px;/)
})

it('hides the page beside the narrow list on every platform', () => {
  const narrow = window.slice(window.indexOf('@media (max-width: 767px)'))
  expect(narrow).toContain(".panel:has([data-settings-view='list']) > .options")
  expect(narrow).not.toContain('data-windows-titlebar')
})
