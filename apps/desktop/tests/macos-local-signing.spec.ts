import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  macOSSigningQualifier,
  parseMacOSDesignatedRequirement,
  resolveMacOSLocalSigningEnvironment,
  resolveMacOSReleaseSigning,
  resolveMacOSSigningMode,
} from '../scripts/desktop-release-environment.mjs'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { withMacOSSigningKeychain } from '../scripts/macos-signing-keychain.mjs'
import { verifyMacOSRelease, verifyMacOSReleaseArtifacts, verifyMacOSReleaseBeforeUpload, type MacOSReleaseVerifier } from '../scripts/verify-macos-release.ts'
import {
  assertMacOSRuntimeSignatureDetails,
  assertMacOSSignatureDetails,
  parseMacOSDesignatedRequirementOutput,
} from '../scripts/verify-macos-signature.mjs'

const APP_ID = 'com.example.desktop'
const SHA1 = '0123456789abcdef0123456789abcdef01234567'
const REQUIREMENT = `identifier "${APP_ID}" and certificate leaf = H"${SHA1}"`
let directory = ''
let requirementFile = ''
let environment: NodeJS.ProcessEnv = {}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'dsh-local-signing-'))
  requirementFile = join(directory, 'designated-requirement.txt')
  await writeFile(requirementFile, `# Designated requirement of locally signed releases\n${REQUIREMENT}\n`)
  environment = {
    DSH_DESKTOP_APP_ID: APP_ID,
    DSH_DESKTOP_MACOS_SIGNING: 'local',
    DSH_DESKTOP_MACOS_DESIGNATED_REQUIREMENT_FILE: requirementFile,
    DSH_DESKTOP_MANDATORY_UPDATE_TEST_ORIGIN: 'https://policy.example.com',
    DSH_DESKTOP_MANDATORY_UPDATE_CONFIG: JSON.stringify({ allowedAuthOrigins: ['https://login.example.com'] }),
    DSH_DESKTOP_TARGET_PLATFORM: 'darwin',
    DSH_DESKTOP_TARGET_ARCH: 'arm64',
    DSH_DESKTOP_AUTO_UPDATE_ENV: 'production',
    DOWNLOAD_PROD_ORIGIN: 'https://downloads.example.com',
    CSC_LINK: '/signing.p12',
    CSC_KEY_PASSWORD: 'export-secret',
  }
})

afterAll(async () => { await rm(directory, { recursive: true, force: true }) })

describe('local macOS release identity', () => {
  it('selects Developer ID by default and local signing from its committed designated requirement', () => {
    expect(resolveMacOSSigningMode({})).toBe('developer-id')
    expect(() => resolveMacOSSigningMode({ DSH_DESKTOP_MACOS_SIGNING: 'adhoc' })).toThrow(/"developer-id" or "local"/u)
    const signing = resolveMacOSReleaseSigning(environment)
    expect(signing).toEqual({ kind: 'local', designatedRequirement: REQUIREMENT, certificateSha1: SHA1 })
    expect(macOSSigningQualifier(signing)).toBe(SHA1.toUpperCase())
    expect(macOSSigningQualifier({ kind: 'developer-id', signingIdentity: 'Example (TEAMID1234)', teamId: 'TEAMID1234' })).toBe('Example (TEAMID1234)')
  })

  it('rejects a requirement that is missing, malformed, ambiguous, or names another application', () => {
    expect(() => resolveMacOSLocalSigningEnvironment({ ...environment, DSH_DESKTOP_MACOS_DESIGNATED_REQUIREMENT_FILE: join(directory, 'missing.txt') }))
      .toThrow(/cannot read the designated requirement file/u)
    expect(() => parseMacOSDesignatedRequirement(`${REQUIREMENT}\n${REQUIREMENT}\n`, APP_ID)).toThrow(/exactly one/u)
    expect(() => parseMacOSDesignatedRequirement(REQUIREMENT.replace(SHA1, SHA1.toUpperCase()), APP_ID)).toThrow(/40 lowercase hex/u)
    expect(() => parseMacOSDesignatedRequirement(`${REQUIREMENT} and anchor apple`, APP_ID)).toThrow(/must read/u)
    expect(() => parseMacOSDesignatedRequirement(REQUIREMENT, 'com.example.other')).toThrow(/not DSH_DESKTOP_APP_ID com\.example\.other/u)
  })

  it('accepts one self-signed authority without a Team ID and rejects Apple-issued or extra authorities', () => {
    const expected = resolveMacOSLocalSigningEnvironment(environment)
    const details = ['Authority=tBelt Code Local Signing', 'TeamIdentifier=not set', 'Timestamp=21 Dec 2026 at 10:00:00',
      'CodeDirectory v=20500 size=773 flags=0x10000(runtime) hashes=13+7 location=embedded'].join('\n')
    expect(() => { assertMacOSRuntimeSignatureDetails(details, expected) }).not.toThrow()
    expect(() => { assertMacOSSignatureDetails(details.replace('TeamIdentifier=not set', 'TeamIdentifier=TEAMID1234'), expected) })
      .toThrow(/local release identity/u)
    expect(() => { assertMacOSSignatureDetails(`${details}\nAuthority=Apple Root CA`, expected) }).toThrow(/local release identity/u)
  })

  it('reads the designated requirement codesign prints', () => {
    expect(parseMacOSDesignatedRequirementOutput(`Executable=/App.app/Contents/MacOS/App\ndesignated => ${REQUIREMENT}\n`)).toBe(REQUIREMENT)
    expect(parseMacOSDesignatedRequirementOutput(`# designated => cdhash H"${SHA1}"\n`)).toBe(`cdhash H"${SHA1}"`)
    expect(parseMacOSDesignatedRequirementOutput('Executable=/App.app/Contents/MacOS/App\n')).toBeUndefined()
  })
})

describe('local macOS release packaging', () => {
  it('signs with the pinned certificate, keeps the update feed, and never notarizes', async () => {
    const config = createElectronBuilderConfig(environment, 'darwin', 'arm64')
    expect(config).toMatchObject({
      mac: { identity: SHA1.toUpperCase(), forceCodeSigning: true, hardenedRuntime: true, notarize: false },
      dmg: { sign: true },
      publish: [{ provider: 'generic', url: 'https://downloads.example.com/dsh-desk/feeds/mac-arm64/' }],
    })
    expect(await config.artifactBuildCompleted({ file: '/tmp/release.dmg' })).toBeUndefined()
  })

  it('requires the imported p12 to be the pinned, trusted code-signing identity before the build', async () => {
    const security = { certificates: `SHA-1 hash: ${SHA1.toUpperCase()}\n`, identities: `  1) ${SHA1.toUpperCase()} "tBelt Code Local Signing"\n` }
    const run = vi.fn((_command: string, args: string[]) => {
      if (args[0] === 'find-certificate') return security.certificates
      if (args[0] === 'find-identity') return security.identities
      return '    "/Users/example/Library/Keychains/login.keychain-db"\n'
    })
    const action = vi.fn(async () => {})
    await withMacOSSigningKeychain(environment, action, run)
    expect(action).toHaveBeenCalledOnce()
    const probe = run.mock.calls.find(([command, args]) => command === '/usr/bin/codesign' && args[0] === '--force')![1]
    expect(probe[probe.indexOf('--sign') + 1]).toBe(SHA1.toUpperCase())
    security.identities = '     0 valid identities found\n'
    await expect(withMacOSSigningKeychain(environment, action, run)).rejects.toThrow(/trust it for code signing/u)
    security.certificates = 'SHA-1 hash: FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF\n'
    await expect(withMacOSSigningKeychain(environment, action, run)).rejects.toThrow(/designated requirement pins/u)
    expect(action).toHaveBeenCalledOnce()
    expect(run.mock.calls.at(-1)?.[1][0]).toBe('delete-keychain')
  })
})

describe('local macOS release artifacts before upload', () => {
  function verifier(failure?: string): MacOSReleaseVerifier & { calls: string[] } {
    const calls: string[] = []
    return {
      calls,
      run: (command, args) => { calls.push(`${command} ${args[0]}`) },
      verifyApplication: (appPath) => {
        calls.push(`application ${appPath.split(/[\\/]/u).slice(-2).join('/')}`)
        if (failure === 'application') throw new Error('designated requirement mismatch')
      },
      verifyDiskImage: (path) => { calls.push(`disk image ${path}`) },
    }
  }

  it('checks the application inside the ZIP and the mounted DMG, ignoring other files', () => {
    const tools = verifier()
    expect(verifyMacOSReleaseArtifacts(['/release/app.dmg', '/release/app.zip', '/release/app.zip.blockmap'],
      resolveMacOSLocalSigningEnvironment(environment), tools)).toBe(2)
    expect(tools.calls).toEqual([
      'disk image /release/app.dmg',
      '/usr/bin/hdiutil attach',
      'application 0/tBelt Code.app',
      '/usr/bin/hdiutil detach',
      '/usr/bin/ditto -x',
      'application 1/tBelt Code.app',
    ])
  })

  it('detaches the disk image and fails when the requirement does not match', () => {
    const tools = verifier('application')
    expect(() => { verifyMacOSRelease(['/release/app.dmg'], environment, tools) }).toThrow(/designated requirement mismatch/u)
    expect(tools.calls.at(-1)).toBe('/usr/bin/hdiutil detach')
  })

  it('refuses a release with nothing to check', () => {
    expect(() => { verifyMacOSRelease(['/release/nightly-mac.yml'], environment, verifier()) }).toThrow(/no ZIP or DMG/u)
  })

  it.each([
    ['ad-hoc signed', {}],
    ['Developer ID signed', { DSH_DESKTOP_MACOS_SIGNING: 'developer-id' }],
  ])('refuses to upload an %s release before opening it', (_signing, settings) => {
    const tools = verifier()
    expect(() => { verifyMacOSReleaseBeforeUpload(['/release/app.zip'], settings, tools) }).toThrow(/only a release signed with the committed certificate/u)
    expect(tools.calls).toEqual([])
  })

  it('refuses to upload a release checked against another requirement file', () => {
    const tools = verifier()
    expect(() => { verifyMacOSReleaseBeforeUpload(['/release/app.zip'], environment, tools) }).toThrow(/another designated requirement file/u)
    expect(tools.calls).toEqual([])
  })

  it('checks an upload against the committed requirement', () => {
    const tools = verifier()
    verifyMacOSReleaseBeforeUpload(['/release/app.zip'],
      { ...environment, DSH_DESKTOP_APP_ID: 'com.tbelt.code', DSH_DESKTOP_MACOS_DESIGNATED_REQUIREMENT_FILE: undefined }, tools)
    expect(tools.calls).toContain('application 0/tBelt Code.app')
  })
})
