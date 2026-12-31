/** Validate the assembled application, including native Office conversion outside ASAR. */
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { resolveDesktopBuildTarget, resolveDesktopTargetBuildPaths } from './desktop-build-paths.mjs'
import { readDesktopRuntime, verifyDesktopRuntime } from '../src/runtime-tree.ts'
import { resolveMacOSReleaseSigning } from './desktop-release-environment.mjs'
import { verifyMacOSCuaHelper } from './macos-cua-helper.ts'
import { verifyWindowsCode } from './windows-runtime-signature.mjs'
import { smokePreparedRuntime } from './smoke-prepared-runtime.ts'
import { resolveDesktopPackageTarget } from './package-target.ts'
import { PRODUCT_ARTIFACT_SLUG, PRODUCT_NAME } from './desktop-product.mjs'

function packagedPaths(): { application: string; resources: string; executable: string } {
  if (windows) {
    const application = join(artifacts, 'win-unpacked')
    return { application, resources: join(application, 'resources'), executable: join(application, `${PRODUCT_NAME}.exe`) }
  }
  if (target === 'linux-x64') {
    const application = join(artifacts, 'linux-unpacked')
    return { application, resources: join(application, 'resources'), executable: join(application, PRODUCT_ARTIFACT_SLUG) }
  }
  const application = join(artifacts, target === 'mac-arm64' ? 'mac-arm64' : 'mac', `${PRODUCT_NAME}.app`, 'Contents')
  return { application, resources: join(application, 'Resources'), executable: join(application, 'MacOS', PRODUCT_NAME) }
}

const paths = resolveDesktopTargetBuildPaths()
const { values } = parseArgs({ options: {
  unsigned: { type: 'boolean', default: false },
  'unsigned-release': { type: 'boolean', default: false },
}, allowPositionals: false })
const target = resolveDesktopBuildTarget()
const windows = target === 'win-x64'
if (values.unsigned && !windows) throw new Error('desktop smoke: unsigned artifacts require Windows')
const artifacts = values.unsigned ? paths.unsignedArtifacts : paths.artifacts
const { application, resources, executable } = packagedPaths()
const { platform, arch } = resolveDesktopPackageTarget(target)
const descriptor = await verifyDesktopRuntime(paths.dsh, readDesktopRuntime(paths.dsh).release.version, { platform, arch })
// An unsigned release is built into the release artifacts directory but carries no Authenticode signatures.
if (windows && !values.unsigned && !values['unsigned-release']) await verifyWindowsCode(application)
if (platform === 'darwin') {
  const signing = values['unsigned-release'] ? undefined : resolveMacOSReleaseSigning(process.env)
  const helper = verifyMacOSCuaHelper(join(resources, 'app.asar.unpacked', 'dsh'), arch, signing)
  console.log(`desktop smoke: Computer Use helper verified (${signing?.kind ?? 'ad-hoc'} signing) at ${helper}`)
}
await smokePreparedRuntime(join(resources, 'app.asar', 'dsh'), executable, join(resources, 'runtime'), descriptor)
