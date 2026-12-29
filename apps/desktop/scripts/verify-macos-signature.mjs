/** Sign runtime code and verify that packaged macOS artifacts carry the release identity of their signing mode. */

import { spawn, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { macOSSigningQualifier, resolveMacOSReleaseSigning } from './desktop-release-environment.mjs'
import { loadDesktopPackageEnvironment } from './desktop-package-environment.mjs'

/** @typedef {import('./desktop-release-environment.mjs').MacOSReleaseSigning} MacOSReleaseSigning */

/**
 * Reject signature metadata that does not carry the release identity: the Developer ID authority and team, or for
 * local signing one self-signed authority without a Team ID. The local certificate itself is pinned by
 * {@link verifyMacOSLocalCertificate}.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function assertMacOSSignatureDetails(details, expected) {
  const lines = details.split(/\r?\n/u).map(line => line.trim())
  const fields = new Set(lines)
  if (expected.kind === 'local') {
    const authorities = lines.filter(line => line.startsWith('Authority='))
    if (authorities.length !== 1 || !fields.has('TeamIdentifier=not set')) {
      throw new Error('desktop macOS signing: signature does not match the local release identity; expected one self-signed authority and TeamIdentifier=not set')
    }
    return
  }
  const expectedAuthority = `Authority=Developer ID Application: ${expected.signingIdentity}`
  const expectedTeam = `TeamIdentifier=${expected.teamId}`
  const missing = [expectedAuthority, expectedTeam].filter(field => !fields.has(field))
  if (missing.length > 0) {
    throw new Error(`desktop macOS signing: signature does not match the release identity; missing ${missing.join(', ')}`)
  }
}

/**
 * Require the signature properties Apple validates for executable runtime content.
 * @param {string} details - Output from `codesign --display --verbose=4`.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function assertMacOSRuntimeSignatureDetails(details, expected) {
  assertMacOSSignatureDetails(details, expected)
  const fields = details.split(/\r?\n/u).map(line => line.trim())
  if (!fields.some(line => /^Timestamp=.+/u.test(line))) {
    throw new Error('desktop macOS signing: runtime signature has no secure timestamp')
  }
  if (!fields.some(line => /\bflags=0x[0-9a-f]+\(runtime\)(?:\s|$)/iu.test(line))) {
    throw new Error('desktop macOS signing: runtime signature does not enable hardened runtime')
  }
}

/**
 * Execute one Apple release tool and return its diagnostic streams.
 * @param {string} command - Absolute executable path.
 * @param {readonly string[]} args - Tool arguments.
 * @param {string} label - Stable diagnostic name.
 * @returns {string} Combined stdout and stderr.
 */
function runAppleCommand(command, args, label) {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  if (result.error !== undefined) {
    throw new Error(`desktop macOS signing: could not execute ${label}: ${result.error.message}`)
  }
  if (result.signal !== null) {
    throw new Error(`desktop macOS signing: ${label} was terminated by ${result.signal}`)
  }
  if (result.status !== 0) {
    const diagnostic = `${result.stdout}${result.stderr}`.trim()
    throw new Error(`desktop macOS signing: ${label} exited with ${String(result.status)}${diagnostic === '' ? '' : `: ${diagnostic}`}`)
  }
  return `${result.stdout}${result.stderr}`
}

/**
 * Execute one Apple release tool without blocking other independent runtime signers.
 * @param {string} command - Absolute executable path.
 * @param {readonly string[]} args - Tool arguments.
 * @param {string} label - Stable diagnostic name.
 * @returns {Promise<string>} Combined stdout and stderr after process exit.
 */
function runAppleCommandAsync(command, args, label) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let spawnError
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.once('error', error => { spawnError = error })
    child.once('close', (code, signal) => {
      if (spawnError !== undefined) {
        reject(new Error(`desktop macOS signing: could not execute ${label}: ${spawnError.message}`))
        return
      }
      if (signal !== null) {
        reject(new Error(`desktop macOS signing: ${label} was terminated by ${signal}`))
        return
      }
      if (code !== 0) {
        const diagnostic = `${stdout}${stderr}`.trim()
        reject(new Error(`desktop macOS signing: ${label} exited with ${String(code)}${diagnostic === '' ? '' : `: ${diagnostic}`}`))
        return
      }
      resolvePromise(`${stdout}${stderr}`)
    })
  })
}

/**
 * Execute Apple's code-signing tool and return its diagnostic streams.
 * @param {readonly string[]} args - Arguments passed to `/usr/bin/codesign`.
 * @returns {string} Combined stdout and stderr.
 */
function runCodeSign(args) {
  return runAppleCommand('/usr/bin/codesign', args, 'codesign')
}

/**
 * Sign one Mach-O file using the packaging-owned CSC_KEYCHAIN; missing setup rejects before signing.
 * @param {string} path - Writable standalone Mach-O file.
 * @param {string} identifier - Stable code-signing identifier derived from the release app ID and CAS digest.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @param {string | undefined} entitlements - Optional entitlement plist for this executable.
 * @returns {Promise<void>} Resolves after codesign exits successfully.
 */
export async function signMacOSRuntimeCode(path, identifier, expected, entitlements) {
  const keychain = process.env.CSC_KEYCHAIN
  if (!keychain) throw new Error('desktop macOS signing: run through the package command to prepare the signing keychain')
  await runAppleCommandAsync('/usr/bin/codesign', [
    '--force',
    '--sign', macOSSigningQualifier(expected),
    '--keychain', keychain,
    '--identifier', identifier,
    '--timestamp',
    '--options', 'runtime',
    ...(entitlements === undefined ? [] : ['--entitlements', entitlements]),
    path,
  ], 'codesign')
}

/**
 * Verify one Mach-O file embedded in the runtime tree.
 * @param {string} path - Mach-O file to inspect.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function verifyMacOSRuntimeCode(path, expected) {
  runCodeSign(['--verify', '--strict', '--verbose=2', path])
  const details = runCodeSign(['--display', '--verbose=4', path])
  assertMacOSRuntimeSignatureDetails(details, expected)
  if (expected.kind === 'local') verifyMacOSLocalCertificate(path, expected, false)
}

/**
 * Require that code is signed by the certificate a local release pins.
 * @param {string} path - Signed file or bundle.
 * @param {{ certificateSha1: string }} expected - Local release identity.
 * @param {boolean} deep - Whether nested code must also carry valid signatures; the requirement applies to `path`.
 * @returns {void}
 */
export function verifyMacOSLocalCertificate(path, expected, deep) {
  runCodeSign(['--verify', ...(deep ? ['--deep'] : []), '--strict', '-R', `=certificate leaf = H"${expected.certificateSha1}"`, path])
}

/**
 * Read the designated requirement an application's signature carries.
 * @param {string} output - Output from `codesign --display -r-`.
 * @returns {string | undefined} The requirement after `designated =>`, when present.
 */
export function parseMacOSDesignatedRequirementOutput(output) {
  for (const line of output.split(/\r?\n/u)) {
    const match = /^(?:# )?designated => (.+)$/u.exec(line.trim())
    if (match !== null) return match[1].trim()
  }
  return undefined
}

/**
 * Require that an application carries exactly the committed designated requirement of a local release.
 * @param {string} appPath - Signed `.app` directory.
 * @param {{ designatedRequirement: string }} expected - Local release identity.
 * @returns {void}
 */
export function verifyMacOSDesignatedRequirement(appPath, expected) {
  const actual = parseMacOSDesignatedRequirementOutput(runCodeSign(['--display', '-r-', appPath]))
  if (actual !== expected.designatedRequirement) {
    throw new Error(`desktop macOS signing: ${appPath} carries the designated requirement ${actual === undefined ? '(none)' : JSON.stringify(actual)}, not the committed ${JSON.stringify(expected.designatedRequirement)}`)
  }
  // A requirement argument starting with "=" is requirement text rather than a file path.
  runCodeSign(['--verify', '--strict', '-R', `=${expected.designatedRequirement}`, appPath])
}

/**
 * Verify the full application signature and its release owner.
 * @param {string} appPath - Path to the packaged `.app` directory.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function verifyMacOSSignature(appPath, expected) {
  runCodeSign(['--verify', '--deep', '--strict', '--verbose=2', appPath])
  const details = runCodeSign(['--display', '--verbose=4', appPath])
  assertMacOSSignatureDetails(details, expected)
  if (expected.kind === 'local') {
    verifyMacOSLocalCertificate(appPath, expected, true)
    verifyMacOSDesignatedRequirement(appPath, expected)
  }
}

/**
 * Verify a helper application embedded in the runtime: a Developer ID helper must be notarized and accepted by
 * Gatekeeper; a locally signed helper must be signed throughout by the pinned certificate.
 * @param {string} appPath - Helper `.app` directory.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function verifyMacOSHelperApplication(appPath, expected) {
  switch (expected.kind) {
    case 'developer-id':
      verifyMacOSNotarizedApplication(appPath, expected)
      return
    case 'local': {
      runCodeSign(['--verify', '--deep', '--strict', '--verbose=2', appPath])
      assertMacOSSignatureDetails(runCodeSign(['--display', '--verbose=4', appPath]), expected)
      verifyMacOSLocalCertificate(appPath, expected, true)
      return
    }
    default: throw new Error('desktop macOS signing: unknown release identity')
  }
}

/**
 * Verify an independently distributed application's signature, ticket, and Gatekeeper acceptance.
 * @param {string} appPath - Path to the stapled `.app` directory.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function verifyMacOSNotarizedApplication(appPath, expected) {
  verifyMacOSSignature(appPath, expected)
  runAppleCommand('/usr/bin/xcrun', ['stapler', 'validate', appPath], 'stapler validate')
  runAppleCommand('/usr/sbin/spctl', ['--assess', '--type', 'execute', '--verbose=4', appPath], 'spctl')
}

/**
 * Verify the release identity, stapled ticket, and Gatekeeper acceptance of one disk image.
 * @param {string} diskImagePath - Path to the packaged `.dmg` file.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function verifyMacOSDiskImage(diskImagePath, expected) {
  runCodeSign(['--verify', '--strict', '--verbose=2', diskImagePath])
  const details = runCodeSign(['--display', '--verbose=4', diskImagePath])
  assertMacOSSignatureDetails(details, expected)
  runAppleCommand('/usr/bin/xcrun', ['stapler', 'validate', diskImagePath], 'stapler validate')
  runAppleCommand('/usr/sbin/spctl', ['--assess', '--type', 'install', '--verbose=4', diskImagePath], 'spctl')
}

/**
 * Verify the macOS application produced by electron-builder's signing phase.
 * @param {{ electronPlatformName: string, appOutDir: string, packager: { appInfo: { productFilename: string } } }} context - electron-builder hook context.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {void}
 */
export function verifyMacOSSignatureAfterSign(context, expected) {
  if (context.electronPlatformName !== 'darwin') return
  const appPath = resolve(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  verifyMacOSSignature(appPath, expected)
  process.stdout.write(`desktop macOS signing: verified ${describeMacOSReleaseSigning(expected)}\n`)
}

/**
 * Describe a release identity for logs.
 * @param {MacOSReleaseSigning} expected - Release identity.
 * @returns {string} Developer ID authority and team, or the local designated requirement.
 */
export function describeMacOSReleaseSigning(expected) {
  return expected.kind === 'local'
    ? `local signature ${expected.designatedRequirement}`
    : `Developer ID Application: ${expected.signingIdentity} (${expected.teamId})`
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  const cliArgs = process.argv[2] === '--' ? process.argv.slice(3) : process.argv.slice(2)
  const appPath = cliArgs[0]
  if (appPath === undefined || cliArgs.length !== 1) {
    throw new Error('usage: node scripts/verify-macos-signature.mjs <path-to-app>')
  }
  const expected = resolveMacOSReleaseSigning(loadDesktopPackageEnvironment('darwin'))
  verifyMacOSSignature(resolve(appPath), expected)
  process.stdout.write(`desktop macOS signing: verified ${describeMacOSReleaseSigning(expected)}\n`)
}
