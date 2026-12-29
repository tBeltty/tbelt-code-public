/** Environment variable that supplies the Electron application identifier. */
export const DESKTOP_APP_ID_ENV: 'DSH_DESKTOP_APP_ID'

/** Environment variable that supplies electron-builder's macOS certificate qualifier. */
export const MACOS_SIGNING_IDENTITY_ENV: 'DSH_DESKTOP_MACOS_SIGNING_IDENTITY'

/** Environment variable that supplies the expected Apple Developer Team ID. */
export const MACOS_TEAM_ID_ENV: 'DSH_DESKTOP_MACOS_TEAM_ID'

/** Environment variable that selects how a macOS release is signed: `developer-id` (default) or `local`. */
export const MACOS_SIGNING_ENV: 'DSH_DESKTOP_MACOS_SIGNING'

/** Environment variable that names a designated requirement file other than the committed one. */
export const MACOS_DESIGNATED_REQUIREMENT_FILE_ENV: 'DSH_DESKTOP_MACOS_DESIGNATED_REQUIREMENT_FILE'

/** Committed designated requirement every locally signed release must carry. */
export const MACOS_DESIGNATED_REQUIREMENT_FILE: string

/** Environment variable that selects the npm registry used for the bundled runtime install. */
export const NPM_REGISTRY_ENV: 'DSH_DESKTOP_NPM_REGISTRY'

/** Developer ID identity expected on a notarized macOS release. */
export interface MacOSSigningEnvironment {
  readonly kind: 'developer-id'
  readonly signingIdentity: string
  readonly teamId: string
}

/** Self-signed identity expected on a locally signed macOS release, pinned by its committed designated requirement. */
export interface MacOSLocalSigningEnvironment {
  readonly kind: 'local'
  /** The exact line `codesign -d -r-` prints for the application. */
  readonly designatedRequirement: string
  /** Lowercase SHA-1 of the leaf certificate the requirement pins. */
  readonly certificateSha1: string
}

/** Identity a macOS release must carry in its selected signing mode. */
export type MacOSReleaseSigning = MacOSSigningEnvironment | MacOSLocalSigningEnvironment

/** Apple ID credentials accepted by notarytool. */
export interface MacOSAppleIdNotarizationEnvironment {
  readonly appleId: string
  readonly appleIdPassword: string
  readonly teamId: string
}

/** App Store Connect API credentials accepted by notarytool. */
export interface MacOSApiKeyNotarizationEnvironment {
  readonly appleApiKey: string
  readonly appleApiKeyId: string
  readonly appleApiIssuer: string
}

/** Keychain profile accepted by notarytool. */
export interface MacOSKeychainNotarizationEnvironment {
  readonly keychainProfile: string
  readonly keychain?: string
}

/** One complete credential strategy accepted by notarytool. */
export type MacOSNotarizationEnvironment =
  | MacOSAppleIdNotarizationEnvironment
  | MacOSApiKeyNotarizationEnvironment
  | MacOSKeychainNotarizationEnvironment

/**
 * Resolve and validate the application identifier shared by every platform target.
 * @param env - Packaging environment.
 * @returns Reverse-DNS application identifier.
 */
export function resolveDesktopAppId(env: NodeJS.ProcessEnv): string

/**
 * Resolve the npm registry used to materialize the bundled runtime and its external dependencies.
 * @param env - Packaging environment.
 * @returns Registry origin; the public registry unless a local mirror is configured.
 */
export function resolveNpmRegistry(env: NodeJS.ProcessEnv): string

/**
 * Resolve and validate the public identity expected on a macOS release.
 * @param env - Packaging environment.
 * @returns Expected certificate qualifier and Team ID.
 */
export function resolveMacOSSigningEnvironment(env: NodeJS.ProcessEnv): MacOSSigningEnvironment

/**
 * Resolve how a macOS release is signed.
 * @param env - Packaging environment.
 * @returns `developer-id` when the setting is absent.
 */
export function resolveMacOSSigningMode(env: NodeJS.ProcessEnv): 'developer-id' | 'local'

/**
 * Parse the one designated requirement line of a requirement file. Comment and blank lines are ignored.
 * @param text - File contents.
 * @param appId - Application identifier the requirement must name.
 * @returns Requirement line and the lowercase leaf certificate SHA-1 it pins.
 */
export function parseMacOSDesignatedRequirement(text: string, appId: string): Omit<MacOSLocalSigningEnvironment, 'kind'>

/**
 * Resolve the identity of a locally signed macOS release from its committed designated requirement.
 * @param env - Packaging environment.
 * @returns Requirement every release carries and the certificate it pins.
 */
export function resolveMacOSLocalSigningEnvironment(env: NodeJS.ProcessEnv): MacOSLocalSigningEnvironment

/**
 * Resolve the identity a macOS release must carry in its selected signing mode.
 * @param env - Packaging environment.
 * @returns Expected release identity.
 */
export function resolveMacOSReleaseSigning(env: NodeJS.ProcessEnv): MacOSReleaseSigning

/**
 * Return the certificate qualifier electron-builder and codesign select for a release identity.
 * @param signing - Expected release identity.
 * @returns Developer ID name without its prefix, or the uppercase SHA-1 that `security find-identity` prints.
 */
export function macOSSigningQualifier(signing: MacOSReleaseSigning): string

/**
 * Resolve one complete credential set accepted by Apple's notary service.
 * @param env - Packaging environment.
 * @returns Notary credentials without the submitted artifact path.
 */
export function resolveMacOSNotarizationEnvironment(env: NodeJS.ProcessEnv): MacOSNotarizationEnvironment
