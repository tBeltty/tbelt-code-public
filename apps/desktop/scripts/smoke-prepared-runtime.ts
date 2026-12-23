/** Check payloads, `dsh terminal` and Host boot with private native-cache and Harness directories. */
import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { runtimeArchivePath } from '../../desktop-host/src/office-engine.ts'
import { desktopNodeEnvironment } from '../src/node-environment.ts'
import type { DesktopRuntimeDescriptor } from '../src/runtime-tree.ts'
import { scrubWindowsSigningEnvironment } from './windows-sign.mjs'
import { smokeDesktopRuntime } from './smoke-runtime.ts'
import { verifyRuntimeArchive } from './verify-runtime-archive.ts'

/** Checks that run under the target Electron executable, each with the dsh and external runtime directories. */
const ELECTRON_CHECKS = ['runtime-payload-smoke', 'terminal-smoke'] as const

/**
 * Exercise real runtime files and Host composition, including an ASAR root when packaged.
 * @param root Prepared or archived dsh directory.
 * @param node Target Electron executable.
 * @param resourcesRuntime External runtime directory beside the archive.
 * @param descriptor Runtime descriptor already verified against the selected target, which may differ from the build host.
 * @returns Resolves after archive integrity, payload checks, a `dsh terminal` session, Host startup, Office conversion and teardown.
 */
export async function smokePreparedRuntime(
  root: string, node: string, resourcesRuntime: string, descriptor: DesktopRuntimeDescriptor,
): Promise<void> {
  const cache = await mkdtemp(join(tmpdir(), 'desktop-native-smoke-'))
  const environment = { ...scrubWindowsSigningEnvironment(process.env), NODE_OPTIONS: '',
    NARB_NATIVE_CACHE_DIR: cache, NARB_DISABLE_NATIVE_CACHE: '0' }
  try {
    const archive = runtimeArchivePath(root)
    if (archive !== undefined) await verifyRuntimeArchive(archive, descriptor)
    for (const check of ELECTRON_CHECKS) {
      try {
        const { stdout } = await promisify(execFile)(node, [
          '--expose-internals', resolve(import.meta.dirname, `../tests/fixtures/${check}.mjs`), root, resourcesRuntime,
        ], { timeout: 120_000, windowsHide: true,
          env: desktopNodeEnvironment(node, join(resourcesRuntime, 'bin'), environment) })
        process.stdout.write(stdout)
      } catch (error) {
        const failure = error as { code?: unknown; signal?: unknown; killed?: unknown; stdout?: unknown; stderr?: unknown }
        console.error(`${check} exited with code ${String(failure.code)}, signal ${String(failure.signal)}, killed ${String(failure.killed)}`)
        console.error(`--- stdout ---\n${String(failure.stdout ?? '')}\n--- stderr ---\n${String(failure.stderr ?? '')}`)
        throw error
      }
    }
    await smokeDesktopRuntime(root, node, descriptor, environment, resourcesRuntime)
  } finally {
    await rm(cache, { recursive: true, force: true })
  }
}
