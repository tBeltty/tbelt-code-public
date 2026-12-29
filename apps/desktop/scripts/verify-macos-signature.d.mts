import type { MacOSLocalSigningEnvironment, MacOSReleaseSigning, MacOSSigningEnvironment } from './desktop-release-environment.mjs'

/**
 * Reject signature metadata that does not carry the release identity: the Developer ID authority and team, or for
 * local signing one self-signed authority without a Team ID.
 * @param details - Output from `codesign --display --verbose=4`.
 * @param expected - Release identity.
 */
export function assertMacOSSignatureDetails(details: string, expected: MacOSReleaseSigning): void

/**
 * Require the signature properties Apple validates for executable runtime content.
 * @param details - Output from `codesign --display --verbose=4`.
 * @param expected - Public release identity.
 */
export function assertMacOSRuntimeSignatureDetails(details: string, expected: MacOSReleaseSigning): void

/**
 * Sign one Mach-O file using the packaging-owned CSC_KEYCHAIN; missing setup rejects before signing.
 * @param path - Writable standalone Mach-O file.
 * @param identifier - Stable code-signing identifier derived from the release app ID and CAS digest.
 * @param expected - Public release identity.
 * @param entitlements - Optional entitlement plist for this executable.
 * @returns Resolves after codesign exits successfully.
 */
export function signMacOSRuntimeCode(
  path: string,
  identifier: string,
  expected: MacOSReleaseSigning,
  entitlements?: string,
): Promise<void>

/**
 * Verify one Mach-O file embedded in the runtime tree.
 * @param path - Mach-O file to inspect.
 * @param expected - Public release identity.
 */
export function verifyMacOSRuntimeCode(path: string, expected: MacOSReleaseSigning): void

/**
 * Require that code is signed by the certificate a local release pins.
 * @param path - Signed file or bundle.
 * @param expected - Local release identity.
 * @param deep - Whether nested code must also carry valid signatures; the requirement applies to `path`.
 */
export function verifyMacOSLocalCertificate(path: string, expected: Pick<MacOSLocalSigningEnvironment, 'certificateSha1'>, deep: boolean): void

/**
 * Read the designated requirement an application's signature carries.
 * @param output - Output from `codesign --display -r-`.
 * @returns The requirement after `designated =>`, when present.
 */
export function parseMacOSDesignatedRequirementOutput(output: string): string | undefined

/**
 * Require that an application carries exactly the committed designated requirement of a local release.
 * @param appPath - Signed `.app` directory.
 * @param expected - Local release identity.
 */
export function verifyMacOSDesignatedRequirement(appPath: string, expected: Pick<MacOSLocalSigningEnvironment, 'designatedRequirement'>): void

/**
 * Verify the full application signature and its release owner; a local release must also carry the committed
 * designated requirement.
 * @param appPath - Path to the packaged `.app` directory.
 * @param expected - Release identity.
 */
export function verifyMacOSSignature(appPath: string, expected: MacOSReleaseSigning): void

/**
 * Verify a helper application embedded in the runtime: a Developer ID helper must be notarized and accepted by
 * Gatekeeper; a locally signed helper must be signed by the pinned certificate.
 * @param appPath - Helper `.app` directory.
 * @param expected - Release identity.
 */
export function verifyMacOSHelperApplication(appPath: string, expected: MacOSReleaseSigning): void

/**
 * Describe a release identity for logs.
 * @param expected - Release identity.
 * @returns Developer ID authority and team, or the local designated requirement.
 */
export function describeMacOSReleaseSigning(expected: MacOSReleaseSigning): string

/**
 * Verify an independently distributed application's signature, ticket, and Gatekeeper acceptance.
 * @param appPath - Path to the stapled `.app` directory.
 * @param expected - Public release identity.
 */
export function verifyMacOSNotarizedApplication(appPath: string, expected: MacOSSigningEnvironment): void

/**
 * Verify the release identity, stapled ticket, and Gatekeeper acceptance of one disk image.
 * @param diskImagePath - Path to the packaged `.dmg` file.
 * @param expected - Public release identity.
 */
export function verifyMacOSDiskImage(
  diskImagePath: string,
  expected: MacOSSigningEnvironment,
): void

/** Electron-builder fields required to locate a signed macOS application. */
export interface MacOSAfterSignContext {
  readonly electronPlatformName: string
  readonly appOutDir: string
  readonly packager: {
    readonly appInfo: {
      readonly productFilename: string
    }
  }
}

/**
 * Verify the macOS application produced by electron-builder's signing phase.
 * @param context - electron-builder hook context.
 * @param expected - Public release identity.
 */
export function verifyMacOSSignatureAfterSign(
  context: MacOSAfterSignContext,
  expected: MacOSReleaseSigning,
): void
