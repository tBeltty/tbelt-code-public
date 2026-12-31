import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { CUA_APPLICATION, sealCuaApplication } from '../../../scripts/cua-helper/payload.ts'
import { verifyMacOSCuaHelper } from '../scripts/macos-cua-helper.ts'
import { verifyMacOSHelperApplication } from '../scripts/verify-macos-signature.mjs'

vi.mock('../scripts/verify-macos-signature.mjs', () => ({ verifyMacOSHelperApplication: vi.fn() }))
afterEach(() => { vi.mocked(verifyMacOSHelperApplication).mockReset() })

const signing = { kind: 'local' as const, designatedRequirement: 'fixture requirement', certificateSha1: 'ab'.repeat(20) }

function runtime() {
  const root = mkdtempSync(join(tmpdir(), 'desktop-macos-cua-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  return { root, directory: join(root, 'node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64') }
}

function withHelper() {
  const { root, directory } = runtime()
  const staged = join(directory, 'staged', CUA_APPLICATION)
  const executables = ['Contents/MacOS/dsh-cua-native', 'Contents/Helpers/dsh-app-cast-helper']
  for (const path of ['Contents/Info.plist', 'Contents/Resources/DSHComputerUse.icns', 'Contents/_CodeSignature/CodeResources', ...executables]) {
    mkdirSync(dirname(join(staged, path)), { recursive: true })
    writeFileSync(join(staged, path), path)
  }
  for (const path of executables) chmodSync(join(staged, path), 0o755)
  return { root, directory, application: join(directory, sealCuaApplication(directory, staged), CUA_APPLICATION) }
}

it('names the folder when the runtime has no macOS helper', () => {
  const { root, directory } = runtime()
  expect(() => verifyMacOSCuaHelper(root, 'arm64')).toThrow(directory)
})

// Windows has no executable permission bits, which the helper check requires.
it.skipIf(process.platform === 'win32')('accepts a complete helper and checks its signature against the release identity', () => {
  const { root, application } = withHelper()
  expect(verifyMacOSCuaHelper(root, 'arm64')).toBe(application)
  expect(verifyMacOSHelperApplication).not.toHaveBeenCalled()
  expect(verifyMacOSCuaHelper(root, 'arm64', signing)).toBe(application)
  expect(verifyMacOSHelperApplication).toHaveBeenCalledExactlyOnceWith(application, signing)
})

it.skipIf(process.platform === 'win32')('refuses an altered helper and one signed by another identity', () => {
  const { root, directory, application } = withHelper()
  vi.mocked(verifyMacOSHelperApplication).mockImplementationOnce(() => { throw new Error('another signer') })
  expect(() => verifyMacOSCuaHelper(root, 'arm64', signing)).toThrow('another signer')
  writeFileSync(join(application, 'Contents/Info.plist'), 'altered')
  expect(() => verifyMacOSCuaHelper(root, 'arm64', signing)).toThrow(directory)
})
