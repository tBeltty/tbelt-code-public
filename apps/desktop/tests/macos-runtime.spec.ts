import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { signMacOSRuntime } from '../scripts/macos-runtime.ts'
import { signMacOSRuntimeCode, verifyMacOSHelperApplication, verifyMacOSRuntimeCode } from '../scripts/verify-macos-signature.mjs'

vi.mock('../scripts/verify-macos-signature.mjs', () => ({
  signMacOSRuntimeCode: vi.fn(), verifyMacOSHelperApplication: vi.fn(), verifyMacOSRuntimeCode: vi.fn(),
}))
const roots: string[] = []
function root(): string {
  const path = mkdtempSync(join(tmpdir(), 'desktop-signing-'))
  roots.push(path)
  return path
}
const identity = { kind: 'developer-id', signingIdentity: 'Example (TEAMID1234)', teamId: 'TEAMID1234' } as const
afterEach(() => {
  vi.resetAllMocks()
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true })
})
it('signs Mach-O files in their final locations and verifies each signature', async () => {
  const path = root()
  writeFileSync(join(path, 'addon.node'), Buffer.from('cffaedfe00000000', 'hex'))
  writeFileSync(join(path, 'source.js'), 'export {}')
  await expect(signMacOSRuntime(path, 'com.example.app', identity, 'arm64')).resolves.toBe(1)
  expect(signMacOSRuntimeCode).toHaveBeenCalledWith(join(path, 'addon.node'), expect.stringMatching(/^com\.example\.app\.runtime\.[a-f0-9]{64}$/u), identity, undefined)
  expect(verifyMacOSRuntimeCode).toHaveBeenCalledWith(join(path, 'addon.node'), identity)
})
const helperBundle = 'node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64/generation/tBelt Code.app'
function machO(path: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, Buffer.from('cffaedfe00000000', 'hex'))
}

it.skipIf(process.platform === 'win32')('signs the interpreter once and leaves its command aliases as links', async () => {
  const path = root()
  const bin = join(path, 'dependencies/python/bin')
  machO(join(bin, 'python3.12'))
  for (const name of ['python', 'python3']) symlinkSync('python3.12', join(bin, name))
  await expect(signMacOSRuntime(path, 'com.example.app', identity, 'arm64')).resolves.toBe(1)
  expect(vi.mocked(signMacOSRuntimeCode).mock.calls.map(([file]) => file)).toEqual([join(bin, 'python3.12')])
})

it.skipIf(process.platform === 'win32').each(['outside', 'broken'])('refuses a link with an %s target before signing any file', async (kind) => {
  const path = root()
  const outside = root()
  machO(join(path, 'addon.node'))
  machO(join(outside, 'python3.12'))
  symlinkSync(join(outside, kind === 'outside' ? 'python3.12' : 'missing'), join(path, 'python'))
  await expect(signMacOSRuntime(path, 'com.example.app', identity, 'arm64')).rejects.toThrow(kind === 'outside' ? 'link python leaves the signed runtime' : 'ENOENT')
  expect(signMacOSRuntimeCode).not.toHaveBeenCalled()
})

it('verifies the notarized Computer Use helper as a bundle and signs other bundles per file', async () => {
  const path = root()
  machO(join(path, helperBundle, 'Contents/MacOS/dsh-cua-native'))
  writeFileSync(join(path, helperBundle, 'Contents/Info.plist'), '<plist/>')
  // LibreOffice ships an unsigned application bundle whose executables are signed in place.
  const office = join(path, 'node_modules/@deepseek-ai/libreoffice-kit-darwin-arm64/program/LibreOfficeDev.app/Contents/MacOS/soffice')
  machO(office)
  machO(join(path, 'addon.node'))
  await expect(signMacOSRuntime(path, 'com.example.app', identity, 'arm64')).resolves.toBe(2)
  expect(verifyMacOSHelperApplication).toHaveBeenCalledExactlyOnceWith(join(path, helperBundle), identity)
  expect(vi.mocked(signMacOSRuntimeCode).mock.calls.map(([file]) => file).sort()).toEqual([join(path, 'addon.node'), office].sort())
})

it('rejects a helper bundle that fails notarized-application verification before signing any file', async () => {
  const path = root()
  machO(join(path, helperBundle, 'Contents/MacOS/dsh-cua-native'))
  machO(join(path, 'addon.node'))
  vi.mocked(verifyMacOSHelperApplication).mockImplementationOnce(() => { throw new Error('stapler validate exited with 65') })
  await expect(signMacOSRuntime(path, 'com.example.app', identity, 'arm64')).rejects.toThrow('stapler validate')
  expect(signMacOSRuntimeCode).not.toHaveBeenCalled()
})

it('awaits other signers before rejecting and permitting output cleanup', async () => {
  const path = root()
  for (const name of ['a.node', 'b.node']) writeFileSync(join(path, name), Buffer.from('cffaedfe00000000', 'hex'))
  let release!: () => void
  const barrier = new Promise<void>((resolve) => { release = resolve })
  let started!: () => void
  const ready = new Promise<void>((resolve) => { started = resolve })
  vi.mocked(signMacOSRuntimeCode).mockImplementation(async (file) => {
    if (file.endsWith('a.node')) throw new Error('sign failure')
    started()
    await barrier
  })
  let completed = false
  const result = signMacOSRuntime(path, 'com.example.app', identity, 'arm64').catch((error: unknown) => { completed = true; return error })
  try {
    await ready
    expect(completed).toBe(false)
  } finally { release() }
  expect(await result).toBeInstanceOf(AggregateError)
  expect(verifyMacOSRuntimeCode).toHaveBeenCalledWith(join(path, 'b.node'), identity)
})

it.each(['arm64', 'x64'] as const)('selects %s Node entitlements and keeps helpers JIT-only', async (arch) => {
  const path = root()
  mkdirSync(join(path, 'dependencies/node/bin'), { recursive: true })
  const node = join(path, 'dependencies/node/bin/node')
  const addon = join(path, 'addon.node')
  const helpers = ['arm64', 'x64'].map(helperArch => join(path, 'node_modules/@deepseek-ai', `libreoffice-kit-darwin-${helperArch}`, 'bin/libreoffice-kit'))
  for (const helper of helpers) mkdirSync(join(helper, '..'), { recursive: true })
  for (const file of [node, addon, ...helpers]) writeFileSync(file, Buffer.from('cffaedfe00000000', 'hex'))
  await signMacOSRuntime(path, 'com.example.app', identity, arch)
  const nodePlist = join(import.meta.dirname, '../scripts', arch === 'x64' ? 'node-x64-entitlements.plist' : 'jit-entitlements.plist')
  expect(signMacOSRuntimeCode).toHaveBeenCalledWith(node, expect.any(String), identity, nodePlist)
  const xml = readFileSync(nodePlist, 'utf8')
  expect(xml).toMatch(/<key>com\.apple\.security\.cs\.allow-jit<\/key>\s*<true\s*\/>/u)
  expect(/<key>com\.apple\.security\.cs\.allow-unsigned-executable-memory<\/key>\s*<true\s*\/>/u.test(xml)).toBe(arch === 'x64')
  for (const file of helpers) {
    expect(signMacOSRuntimeCode).toHaveBeenCalledWith(file, expect.any(String), identity,
      join(import.meta.dirname, '../scripts/jit-entitlements.plist'))
  }
  expect(signMacOSRuntimeCode).toHaveBeenCalledWith(addon, expect.any(String), identity, undefined)
})
