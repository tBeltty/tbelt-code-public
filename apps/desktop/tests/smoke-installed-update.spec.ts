import { describe, expect, it } from 'vitest'
import { installerVersion, openingState, readPublishedInstaller } from '../scripts/smoke-installed-update.ts'

const FEED_URL = 'https://downloads.example/feeds/win-x64/nightly.yml'
const record = (event: string, version = '1.1.0') => `${JSON.stringify({ event, version })}\n`

describe('readPublishedInstaller', () => {
  it('reads folded and plain top-level values', () => {
    const folded = 'version: 1.0.0\nfiles:\n  - url: other.exe\n    sha512: other\npath: >-\n  https://downloads.example/bin/app.exe\nsha512: >-\n  abc==\nreleaseName: 1.0\n'
    expect(readPublishedInstaller(folded, FEED_URL)).toEqual({ version: '1.0.0', url: 'https://downloads.example/bin/app.exe', sha512: 'abc==' })
    expect(readPublishedInstaller('version: 1.0.0\npath: app.exe\nsha512: abc==\n', FEED_URL).url).toBe('https://downloads.example/feeds/win-x64/app.exe')
  })

  it('refuses a feed whose only checksum belongs to a listed file', () => {
    expect(() => readPublishedInstaller('version: 1.0.0\nfiles:\n  - sha512: abc\npath: app.exe\n', FEED_URL)).toThrow('has no sha512')
  })
})

it('reads a version only from the installer of the target', () => {
  expect(installerVersion('tbelt-code-0.3.0-rc.4.20261223.2116-linux-x64.AppImage', 'linux-x64')).toBe('0.3.0-rc.4.20261223.2116')
  expect(installerVersion('tbelt-code-0.3.0-mac-arm64.dmg', 'mac-arm64')).toBeUndefined()
  expect(installerVersion('tbelt-code-0.3.0-win-x64.exe', 'linux-x64')).toBeUndefined()
})

describe('openingState', () => {
  it('waits until the workspace of the expected version loads', () => {
    expect(openingState('', '1.1.0')).toBe('waiting')
    expect(openingState(`${record('started')}{"event":"works`, '1.1.0')).toBe('waiting')
    expect(openingState(record('started') + record('workspace-ready'), '1.1.0')).toBe('opened')
  })

  it('rejects a failed workspace and an installer that left the old version', () => {
    expect(openingState(record('started') + record('workspace-failed'), '1.1.0')).toContain('failed to open')
    expect(openingState(record('started', '1.0.0') + record('workspace-ready', '1.0.0'), '1.1.0')).toBe('version 1.0.0 started instead of 1.1.0')
  })
})
