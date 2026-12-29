/** Resolve public release identifiers supplied by the packaging environment. */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** Environment variable that supplies the Electron application identifier. */
export const DESKTOP_APP_ID_ENV = 'DSH_DESKTOP_APP_ID'

/** Environment variable that supplies electron-builder's macOS certificate qualifier. */
export const MACOS_SIGNING_IDENTITY_ENV = 'DSH_DESKTOP_MACOS_SIGNING_IDENTITY'

/** Environment variable that supplies the expected Apple Developer Team ID. */
export const MACOS_TEAM_ID_ENV = 'DSH_DESKTOP_MACOS_TEAM_ID'

/** Environment variable that selects how a macOS release is signed: `developer-id` (default) or `local`. */
export const MACOS_SIGNING_ENV = 'DSH_DESKTOP_MACOS_SIGNING'

/** Environment variable that names a designated requirement file other than the committed one. */
export const MACOS_DESIGNATED_REQUIREMENT_FILE_ENV = 'DSH_DESKTOP_MACOS_DESIGNATED_REQUIREMENT_FILE'

/** Committed designated requirement every locally signed release must carry. */
export const MACOS_DESIGNATED_REQUIREMENT_FILE = fileURLToPath(new URL('./macos-designated-requirement.txt', import.meta.url))

/** Environment variable that selects the npm registry used for the bundled runtime install. */
export const NPM_REGISTRY_ENV = 'DSH_DESKTOP_NPM_REGISTRY'

const DEFAULT_NPM_REGISTRY = 'https://registry.npmjs.org/'

const APPLE_API_KEY_ENV = 'APPLE_API_KEY'
const APPLE_API_KEY_ID_ENV = 'APPLE_API_KEY_ID'
const APPLE_API_ISSUER_ENV = 'APPLE_API_ISSUER'
const APPLE_ID_ENV = 'APPLE_ID'
const APPLE_APP_SPECIFIC_PASSWORD_ENV = 'APPLE_APP_SPECIFIC_PASSWORD'
const APPLE_TEAM_ID_ENV = 'APPLE_TEAM_ID'
const APPLE_KEYCHAIN_ENV = 'APPLE_KEYCHAIN'
const APPLE_KEYCHAIN_PROFILE_ENV = 'APPLE_KEYCHAIN_PROFILE'

/**
 * Read one required non-empty environment variable.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @param {string} name - Required variable name.
 * @returns {string} Trimmed variable value.
 */
function requireEnvironmentValue(env, name) {
  const value = env[name]?.trim()
  if (value === undefined || value === '') {
    throw new Error(`desktop release environment: ${name} must be set to a non-empty value`)
  }
  return value
}

/**
 * Resolve the npm registry used to materialize the bundled runtime and its external dependencies.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {string} Registry origin; the public registry unless a local mirror is configured.
 */
export function resolveNpmRegistry(env) {
  const configured = env[NPM_REGISTRY_ENV]?.trim() ?? ''
  if (configured === '') return DEFAULT_NPM_REGISTRY
  let url
  try { url = new URL(configured) }
  catch { throw new Error(`desktop release environment: ${NPM_REGISTRY_ENV} must be an HTTPS origin`) }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== ''
    || (url.pathname !== '/' && url.pathname !== '')) {
    throw new Error(`desktop release environment: ${NPM_REGISTRY_ENV} must be an HTTPS origin without credentials, path, query, or fragment`)
  }
  return url.origin
}

/**
 * Resolve and validate the application identifier shared by every platform target.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {string} Reverse-DNS application identifier.
 */
export function resolveDesktopAppId(env) {
  const appId = requireEnvironmentValue(env, DESKTOP_APP_ID_ENV)
  if (!/^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/u.test(appId)) {
    throw new Error(`desktop release environment: ${DESKTOP_APP_ID_ENV} must be a reverse-DNS identifier`)
  }
  return appId
}

/**
 * Resolve and validate the public identity expected on a macOS release.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {{ kind: 'developer-id', signingIdentity: string, teamId: string }} Expected certificate qualifier and Team ID.
 */
export function resolveMacOSSigningEnvironment(env) {
  const signingIdentity = requireEnvironmentValue(env, MACOS_SIGNING_IDENTITY_ENV)
  if (signingIdentity.startsWith('Developer ID Application:')) {
    throw new Error(`desktop release environment: ${MACOS_SIGNING_IDENTITY_ENV} must omit the "Developer ID Application:" prefix`)
  }
  const teamId = requireEnvironmentValue(env, MACOS_TEAM_ID_ENV)
  if (!/^[A-Z0-9]{10}$/u.test(teamId)) {
    throw new Error(`desktop release environment: ${MACOS_TEAM_ID_ENV} must contain 10 uppercase letters or digits`)
  }
  return { kind: 'developer-id', signingIdentity, teamId }
}

/**
 * Resolve how a macOS release is signed.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {'developer-id' | 'local'} `developer-id` when the setting is absent.
 */
export function resolveMacOSSigningMode(env) {
  const value = env[MACOS_SIGNING_ENV]?.trim() ?? ''
  if (value === '' || value === 'developer-id') return 'developer-id'
  if (value === 'local') return 'local'
  throw new Error(`desktop release environment: ${MACOS_SIGNING_ENV} must be "developer-id" or "local"`)
}

/**
 * Parse the one designated requirement line of a requirement file. Comment and blank lines are ignored.
 * @param {string} text - File contents.
 * @param {string} appId - Application identifier the requirement must name.
 * @returns {{ designatedRequirement: string, certificateSha1: string }} Requirement line and the lowercase leaf certificate SHA-1 it pins.
 */
export function parseMacOSDesignatedRequirement(text, appId) {
  const lines = text.split(/\r?\n/u).map(line => line.trim()).filter(line => line !== '' && !line.startsWith('#'))
  if (lines.length !== 1) {
    throw new Error('desktop release environment: the designated requirement file must hold exactly one requirement line')
  }
  const match = /^identifier "([^"]+)" and certificate leaf = H"([0-9a-f]{40})"$/u.exec(lines[0])
  if (match === null) {
    throw new Error('desktop release environment: the designated requirement must read identifier "<app ID>" and certificate leaf = H"<40 lowercase hex digits>"')
  }
  if (match[1] !== appId) {
    throw new Error(`desktop release environment: the designated requirement names ${match[1]}, not ${DESKTOP_APP_ID_ENV} ${appId}`)
  }
  return { designatedRequirement: lines[0], certificateSha1: match[2] }
}

/**
 * Resolve the identity of a locally signed macOS release from its committed designated requirement.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {{ kind: 'local', designatedRequirement: string, certificateSha1: string }} Requirement every release carries and the certificate it pins.
 */
export function resolveMacOSLocalSigningEnvironment(env) {
  const appId = resolveDesktopAppId(env)
  const override = env[MACOS_DESIGNATED_REQUIREMENT_FILE_ENV]?.trim() ?? ''
  const path = override === '' ? MACOS_DESIGNATED_REQUIREMENT_FILE : override
  let text
  try {
    text = readFileSync(path, 'utf8')
  }
  catch {
    throw new Error(`desktop release environment: cannot read the designated requirement file ${path}; local signing needs the requirement of the signing certificate`)
  }
  return { kind: 'local', ...parseMacOSDesignatedRequirement(text, appId) }
}

/**
 * Resolve the identity a macOS release must carry in its selected signing mode.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {{ kind: 'developer-id', signingIdentity: string, teamId: string } | { kind: 'local', designatedRequirement: string, certificateSha1: string }} Expected release identity.
 */
export function resolveMacOSReleaseSigning(env) {
  const mode = resolveMacOSSigningMode(env)
  switch (mode) {
    case 'developer-id': return resolveMacOSSigningEnvironment(env)
    case 'local': return resolveMacOSLocalSigningEnvironment(env)
    default: throw new Error(`desktop release environment: unknown macOS signing mode ${String(mode)}`)
  }
}

/**
 * Return the certificate qualifier electron-builder and codesign select for a release identity.
 * @param {{ kind: 'developer-id', signingIdentity: string } | { kind: 'local', certificateSha1: string }} signing - Expected release identity.
 * @returns {string} Developer ID name without its prefix, or the uppercase SHA-1 that `security find-identity` prints.
 */
export function macOSSigningQualifier(signing) {
  switch (signing.kind) {
    case 'developer-id': return signing.signingIdentity
    case 'local': return signing.certificateSha1.toUpperCase()
    default: throw new Error('desktop release environment: unknown macOS signing identity')
  }
}

/**
 * Resolve one complete credential set accepted by Apple's notary service.
 * @param {NodeJS.ProcessEnv} env - Packaging environment.
 * @returns {{ appleId: string, appleIdPassword: string, teamId: string } | { appleApiKey: string, appleApiKeyId: string, appleApiIssuer: string } | { keychainProfile: string, keychain?: string }} Notary credentials without the submitted artifact path.
 */
export function resolveMacOSNotarizationEnvironment(env) {
  const appleIdValues = [env[APPLE_ID_ENV], env[APPLE_APP_SPECIFIC_PASSWORD_ENV], env[APPLE_TEAM_ID_ENV]]
  if (appleIdValues.some(value => value !== undefined)) {
    return {
      appleId: requireEnvironmentValue(env, APPLE_ID_ENV),
      appleIdPassword: requireEnvironmentValue(env, APPLE_APP_SPECIFIC_PASSWORD_ENV),
      teamId: requireEnvironmentValue(env, APPLE_TEAM_ID_ENV),
    }
  }

  const apiKeyValues = [env[APPLE_API_KEY_ENV], env[APPLE_API_KEY_ID_ENV], env[APPLE_API_ISSUER_ENV]]
  if (apiKeyValues.some(value => value !== undefined)) {
    return {
      appleApiKey: requireEnvironmentValue(env, APPLE_API_KEY_ENV),
      appleApiKeyId: requireEnvironmentValue(env, APPLE_API_KEY_ID_ENV),
      appleApiIssuer: requireEnvironmentValue(env, APPLE_API_ISSUER_ENV),
    }
  }

  const keychainProfile = env[APPLE_KEYCHAIN_PROFILE_ENV]?.trim()
  if (keychainProfile !== undefined && keychainProfile !== '') {
    const keychain = env[APPLE_KEYCHAIN_ENV]?.trim()
    return keychain === undefined || keychain === ''
      ? { keychainProfile }
      : { keychainProfile, keychain }
  }

  throw new Error('desktop release environment: macOS packaging requires APPLE_API_KEY, APPLE_API_KEY_ID, and APPLE_API_ISSUER; APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, and APPLE_TEAM_ID; or APPLE_KEYCHAIN_PROFILE')
}
