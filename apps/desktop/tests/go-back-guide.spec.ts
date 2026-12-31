import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readGoBackGuide } from '../scripts/go-back-guide.ts'

const guide = readFileSync(new URL('../../../docs/user/guide/previous-version.md', import.meta.url), 'utf8')

describe('readGoBackGuide', () => {
  it('reads the commands and the download that each reader sees', () => {
    const linux = readGoBackGuide(guide, 'linux-x64'), windows = readGoBackGuide(guide, 'win-x64')
    expect(linux.commands).toMatch(/^cd "\$\{DSH_HOME:-\$HOME\/\.tbelt-code\}\/storages"\n[\s\S]*done\n$/u)
    expect(linux.installer).toMatch(/-linux-x64\.AppImage$/u)
    expect(windows.commands).toMatch(/^\$ErrorActionPreference = 'Stop'\n[\s\S]*\}\n$/u)
    expect(windows.installer).toMatch(/-win-x64\.exe$/u)
    expect(readGoBackGuide(guide.replaceAll('\n', '\r\n'), 'win-x64')).toEqual(windows)
  })

  it('refuses a guide without commands for the reader or with an ambiguous download', () => {
    expect(() => readGoBackGuide(guide.replace('[Windows]\n', '[PowerShell]\n'), 'win-x64')).toThrow('no commands for Windows')
    expect(() => readGoBackGuide(guide.replaceAll('/linux-x64/', '/linux/'), 'linux-x64')).toThrow('found 0')
    expect(() => readGoBackGuide(`${guide}\n[Linux](https://downloads.example/linux-x64/old.AppImage)\n`, 'linux-x64')).toThrow('found 2')
  })
})
