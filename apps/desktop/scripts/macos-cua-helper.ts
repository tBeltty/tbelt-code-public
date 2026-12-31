/** Build arguments and verification of the Computer Use helper application a macOS release contains. */
import { isAbsolute, join } from 'node:path'
import { readCuaApplication } from '../../../scripts/cua-helper/payload.ts'
import { macOSSigningQualifier, resolveMacOSReleaseSigning, resolveMacOSSigningMode } from './desktop-release-environment.mjs'
import { verifyMacOSHelperApplication } from './verify-macos-signature.mjs'

/** Provider workspace whose `native/bin` enters the package set. */
export const MACOS_CUA_PROVIDER = 'packages/computer-use/cua-macos'

/** Identity that signs the packaged application and its helper. */
type MacOSReleaseSigning = ReturnType<typeof resolveMacOSReleaseSigning>

/**
 * Resolve how packaging builds the helper with the signature of the application that contains it.
 * @param environment - Packaging environment; local signing reads its keychain from `CSC_KEYCHAIN`.
 * @param arch - Installer target architecture.
 * @param unsignedRelease - Whether the application is ad-hoc signed instead of carrying a release identity.
 * @returns pnpm arguments, or undefined for Developer ID, whose notarized helper is staged before packaging.
 * @throws If local signing has no absolute keychain path or no valid designated requirement.
 */
export function macOSCuaHelperBuild(environment: NodeJS.ProcessEnv, arch: 'arm64' | 'x64', unsignedRelease: boolean): string[] | undefined {
  const build = ['--dir', MACOS_CUA_PROVIDER, 'run', 'build:native', '--arch', arch === 'x64' ? 'x86_64' : arch]
  if (unsignedRelease) return build
  if (resolveMacOSSigningMode(environment) === 'developer-id') return undefined
  const keychain = environment.CSC_KEYCHAIN
  if (keychain === undefined || !isAbsolute(keychain)) {
    throw new Error('desktop package: signing the Computer Use helper requires the absolute path of the signing keychain in CSC_KEYCHAIN')
  }
  return [...build, '--identity', macOSSigningQualifier(resolveMacOSReleaseSigning(environment)), '--keychain', keychain]
}

/**
 * Require one complete helper application in a Desktop runtime.
 * @param root - Runtime directory containing node_modules, on the file system rather than inside ASAR.
 * @param arch - Installer target architecture.
 * @param signing - Release identity the helper must carry; omit it to check the files only.
 * @returns Path of the verified helper application.
 * @throws If the helper is missing, incomplete, altered, or signed by another identity.
 */
export function verifyMacOSCuaHelper(root: string, arch: 'arm64' | 'x64', signing?: MacOSReleaseSigning): string {
  const directory = join(root, 'node_modules/@deepseek-ai/dsh-cua-macos/native/bin', `darwin-${arch}`)
  let application: string
  try {
    application = readCuaApplication(directory).application
  } catch (cause) {
    throw new Error(`desktop runtime: expected the Computer Use helper application in ${directory}; check the macOS CUA provider tarball in the package set`, { cause })
  }
  if (signing !== undefined) verifyMacOSHelperApplication(application, signing)
  return application
}
