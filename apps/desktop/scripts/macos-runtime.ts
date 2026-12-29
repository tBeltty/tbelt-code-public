/** Sign final native runtime files before the enclosing Desktop application is signed. */

import { createHash } from 'node:crypto'
import { closeSync, openSync, readdirSync, readSync, realpathSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { MacOSReleaseSigning } from './desktop-release-environment.mjs'
import { cachedMacOSSignature, pruneMacOSSignatureCache } from './macos-signature-cache.ts'
import { macOSCachePolicy } from './macos-cache-policy.ts'
import { signMacOSRuntimeCode, verifyMacOSHelperApplication, verifyMacOSRuntimeCode } from './verify-macos-signature.mjs'

const MACH_O_MAGICS = new Set(['cafebabe', 'cafebabf', 'cefaedfe', 'cffaedfe', 'feedface', 'feedfacf', 'bebafeca', 'bfbafeca'])
/**
 * The signed Computer Use helper bundle containing a runtime path, as staged by `scripts/cua-helper/stage.ts`:
 * `native/bin/darwin-<arch>/<generation>/<name>.app`. Other bundles, such as LibreOffice's unsigned application,
 * are not matched and keep per-file runtime signing.
 */
const CUA_HELPER_BUNDLE = /^(node_modules\/@deepseek-ai\/dsh-cua-macos\/native\/bin\/darwin-[^/]+\/[^/]+\/[^/]+\.app)\//u

function magic(path: string): string {
  const descriptor = openSync(path, 'r')
  try {
    const header = Buffer.alloc(4)
    return readSync(descriptor, header, 0, 4, 0) === 4 ? header.toString('hex') : ''
  } finally { closeSync(descriptor) }
}

/**
 * List a runtime's regular files without following links. A link is skipped when it resolves inside the runtime,
 * because its target is listed itself; the primary runtime's `python` and `python3` are such aliases.
 */
function runtimeCodeCandidates(root: string): string[] {
  const realRoot = realpathSync(root)
  const files: string[] = []
  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      const name = relative(root, path).split(sep).join('/')
      if (entry.isDirectory()) visit(path)
      else if (entry.isFile()) files.push(name)
      else if (!entry.isSymbolicLink()) throw new Error(`desktop runtime: unsupported filesystem entry ${name}`)
      else if (!realpathSync(path).startsWith(`${realRoot}${sep}`)) {
        throw new Error(`desktop runtime: link ${name} leaves the signed runtime`)
      }
    }
  }
  visit(root)
  return files.sort()
}

/**
 * Sign and verify every materialized Mach-O file, awaiting all signers on failure. Files inside the signed Computer
 * Use helper bundles are not re-signed, because signing them breaks the bundle seal and changes the identity macOS
 * grants permissions to; each such bundle is verified against the release identity before any file is signed: a
 * Developer ID bundle by deep signature, stapled ticket, and Gatekeeper acceptance, a locally signed bundle by deep
 * signature and pinned leaf certificate.
 * @param root - Self-contained production runtime; links must resolve inside it.
 * @param appId - Release application identifier.
 * @param expected - Required signing identity.
 * @param arch - Target runtime architecture, independent of the signing host.
 * @param cacheDirectory - Optional content-addressed cache; requires the keychain-owned signing probe.
 * @returns Number of signed native files, excluding files inside verified Computer Use helper bundles.
 * @throws When a link leaves the runtime or is broken, when a helper bundle fails verification, or when any signer fails.
 */
export async function signMacOSRuntime(
  root: string, appId: string, expected: MacOSReleaseSigning, arch: 'arm64' | 'x64', cacheDirectory?: string,
): Promise<number> {
  const bundles = new Set<string>()
  const files: string[] = []
  for (const path of runtimeCodeCandidates(root)) {
    const bundle = CUA_HELPER_BUNDLE.exec(path)?.[1]
    if (bundle !== undefined) bundles.add(bundle)
    else if (MACH_O_MAGICS.has(magic(join(root, path)))) files.push(path)
  }
  for (const bundle of [...bundles].sort()) verifyMacOSHelperApplication(join(root, bundle), expected)
  const policy = cacheDirectory === undefined ? undefined : macOSCachePolicy(process.env.DSH_DESKTOP_MACOS_SIGNING_PROBE ?? '')
  let hits = 0
  let misses = 0
  let next = 0
  const workers = Array.from({ length: Math.min(4, files.length) }, async () => {
    for (;;) {
      const path = files[next++]
      if (path === undefined) return
      const identifier = `${appId}.runtime.${createHash('sha256').update(path).digest('hex')}`
      const isNode = path === 'dependencies/node/bin/node'
      const needsJit = isNode
        || /^node_modules\/@deepseek-ai\/libreoffice-kit-darwin-(?:arm64|x64)\/bin\/libreoffice-kit$/u.test(path)
      const entitlementsFile = isNode && arch === 'x64'
        ? 'node-x64-entitlements.plist' : 'jit-entitlements.plist'
      const entitlements = needsJit ? join(import.meta.dirname, entitlementsFile) : undefined
      const file = join(root, path)
      const thin = ['cefaedfe', 'cffaedfe', 'feedface', 'feedfacf'].includes(magic(file))
      if (cacheDirectory !== undefined && policy !== undefined && thin) {
        if (await cachedMacOSSignature(file, cacheDirectory, policy(identifier, expected, entitlements))) hits++
        else misses++
      } else {
        await signMacOSRuntimeCode(file, identifier, expected, entitlements)
        verifyMacOSRuntimeCode(file, expected)
      }
    }
  })
  const results = await Promise.allSettled(workers)
  const errors = results.filter(result => result.status === 'rejected').map(result => result.reason as unknown)
  if (errors.length > 0) throw new AggregateError(errors, 'desktop runtime: native signing failed')
  if (cacheDirectory !== undefined) {
    pruneMacOSSignatureCache(cacheDirectory)
    console.info(`desktop macOS signing cache: ${hits} hits, ${misses} misses, ${files.length - hits - misses} uncached`)
  }
  return files.length
}
