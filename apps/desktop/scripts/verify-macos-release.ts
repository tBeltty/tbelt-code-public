/** Verify the locally signed application inside each macOS release artifact before it is uploaded. */

import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import {
  resolveMacOSLocalSigningEnvironment,
  resolveMacOSSigningMode,
  type MacOSLocalSigningEnvironment,
} from './desktop-release-environment.mjs'
import { loadDesktopPackageEnvironment } from './desktop-package-environment.mjs'
import { PRODUCT_NAME } from './desktop-product.mjs'
import { describeMacOSReleaseSigning, verifyMacOSLocalCertificate, verifyMacOSSignature } from './verify-macos-signature.mjs'

/** Apple tools that open release artifacts and check what they hold. */
export interface MacOSReleaseVerifier {
  /** Run an Apple command and throw when it fails. */
  readonly run: (command: string, args: readonly string[]) => void
  /** Check an application's deep signature, pinned certificate, and designated requirement. */
  readonly verifyApplication: (appPath: string, expected: MacOSLocalSigningEnvironment) => void
  /** Check that a disk image is signed by the pinned certificate. */
  readonly verifyDiskImage: (path: string, expected: MacOSLocalSigningEnvironment) => void
}

function runAppleCommand(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', timeout: 300_000 })
  if (result.error !== undefined || result.status !== 0 || result.signal !== null) {
    throw new Error(`desktop macOS release: ${basename(command)} ${args[0] ?? ''} failed${result.stderr?.trim() ? `: ${result.stderr.trim()}` : ''}`)
  }
}

const APPLE_VERIFIER: MacOSReleaseVerifier = {
  run: runAppleCommand,
  verifyApplication: verifyMacOSSignature,
  verifyDiskImage: (path, expected) => { verifyMacOSLocalCertificate(path, expected, false) },
}

/**
 * Unpack each ZIP and mount each DMG read-only, then check the application inside against the committed designated
 * requirement. Other artifacts are not inspected. Temporary copies and mounts are removed before returning.
 * @param artifacts - Release artifact paths; `.zip` and `.dmg` files are verified.
 * @param expected - Local release identity from the committed designated requirement.
 * @param verifier - Apple tools, replaceable in tests.
 * @returns Number of verified artifacts.
 * @throws When an artifact cannot be opened or its application does not carry the committed requirement.
 */
export function verifyMacOSReleaseArtifacts(
  artifacts: readonly string[],
  expected: MacOSLocalSigningEnvironment,
  verifier: MacOSReleaseVerifier = APPLE_VERIFIER,
): number {
  const directory = mkdtempSync(join(tmpdir(), 'dsh-macos-release-'))
  let verified = 0
  try {
    for (const [index, artifact] of artifacts.entries()) {
      const destination = join(directory, String(index))
      if (artifact.endsWith('.zip')) {
        verifier.run('/usr/bin/ditto', ['-x', '-k', artifact, destination])
        verifier.verifyApplication(join(destination, `${PRODUCT_NAME}.app`), expected)
        verified++
      }
      else if (artifact.endsWith('.dmg')) {
        verifier.verifyDiskImage(artifact, expected)
        verifier.run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', destination, artifact])
        try {
          verifier.verifyApplication(join(destination, `${PRODUCT_NAME}.app`), expected)
        }
        finally {
          verifier.run('/usr/bin/hdiutil', ['detach', '-force', destination])
        }
        verified++
      }
    }
  }
  finally {
    rmSync(directory, { recursive: true, force: true })
  }
  return verified
}

/**
 * Refuse an upload that installed copies could not update to: every published macOS release carries the committed
 * designated requirement.
 * @param artifacts - Release artifact paths about to be uploaded.
 * @param environment - File-owned macOS release settings.
 * @param verifier - Apple tools, replaceable in tests.
 * @throws When the settings select other signing or another requirement file, or an artifact fails the check.
 */
export function verifyMacOSReleaseBeforeUpload(
  artifacts: readonly string[],
  environment: NodeJS.ProcessEnv,
  verifier: MacOSReleaseVerifier = APPLE_VERIFIER,
): void {
  if (resolveMacOSSigningMode(environment) !== 'local') {
    throw new Error('desktop macOS release: only a release signed with the committed certificate can be uploaded; set DSH_DESKTOP_MACOS_SIGNING=local')
  }
  if (environment.DSH_DESKTOP_MACOS_DESIGNATED_REQUIREMENT_FILE?.trim()) {
    throw new Error('desktop macOS release: a release checked against another designated requirement file cannot be uploaded')
  }
  verifyMacOSRelease(artifacts, environment, verifier)
}

/**
 * Verify locally signed release artifacts against the designated requirement the settings select, without permitting an upload.
 * @param artifacts - Release artifact paths.
 * @param environment - File-owned macOS release settings that select local signing.
 * @param verifier - Apple tools, replaceable in tests.
 * @throws When there is no ZIP or DMG, or an artifact fails the check.
 */
export function verifyMacOSRelease(
  artifacts: readonly string[],
  environment: NodeJS.ProcessEnv,
  verifier: MacOSReleaseVerifier = APPLE_VERIFIER,
): void {
  const expected = resolveMacOSLocalSigningEnvironment(environment)
  if (verifyMacOSReleaseArtifacts(artifacts, expected, verifier) === 0) {
    throw new Error('desktop macOS release: no ZIP or DMG artifact to verify')
  }
  process.stdout.write(`desktop macOS release: verified ${describeMacOSReleaseSigning(expected)}\n`)
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const artifacts = (process.argv[2] === '--' ? process.argv.slice(3) : process.argv.slice(2)).map(path => resolve(path))
  const environment = loadDesktopPackageEnvironment('darwin')
  if (artifacts.length === 0 || resolveMacOSSigningMode(environment) !== 'local') {
    process.stderr.write('usage: tsx scripts/verify-macos-release.ts <artifact.zip|artifact.dmg>... with DSH_DESKTOP_MACOS_SIGNING=local in .env.macos\n')
    process.exitCode = 1
  }
  else verifyMacOSRelease(artifacts, environment)
}
