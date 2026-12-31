/**
 * Install the published Desktop version, open it, install a newer build over it, and open that with the same data.
 *
 * Usage: tsx scripts/smoke-installed-update.ts <linux-x64|mac-arm64|win-x64> <folder with the new installer>
 *
 * The published version comes from the public update feed under DOWNLOAD_PROD_ORIGIN, and its file must match the
 * feed's checksum. Linux replaces the AppImage, macOS replaces the application from the update ZIP, and Windows runs
 * the installer with the arguments of an in-app update. A version passes when it records that its workspace loaded,
 * under its own version number, and is still running five seconds later. The applications get no account and no API
 * key, and their proxy settings point at a closed port. The check does not cover the update prompt or its download.
 *
 * On Windows it installs into the current user's profile and uninstalls at the end, so run it only on a build machine.
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync, closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync,
  readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { PRODUCT_ARTIFACT_SLUG, PRODUCT_NAME } from './desktop-product.mjs'

const FEEDS = {
  'linux-x64': { metadata: 'nightly-linux.yml', extension: 'AppImage' },
  'mac-arm64': { metadata: 'nightly-mac.yml', extension: 'zip' },
  'win-x64': { metadata: 'nightly.yml', extension: 'exe' },
} as const

/** Desktop release target that an update feed serves. */
export type Target = keyof typeof FEEDS

/** The version, file and checksum that an update feed offers. */
export interface PublishedInstaller {
  readonly version: string
  readonly url: string
  readonly sha512: string
}

/**
 * Read the top-level version, path and sha512 of an electron-builder update feed.
 * @param text - Feed YAML; long values may be folded onto the next line.
 * @param feedUrl - Address of the feed, against which a relative path resolves.
 * @returns The published installer.
 * @throws {Error} When the feed lacks one of the three values.
 */
export function readPublishedInstaller(text: string, feedUrl: string): PublishedInstaller {
  const value = (key: string): string => {
    const found = new RegExp(`^${key}:[ \\t]*(?:>-\\r?\\n[ \\t]+)?(\\S+)[ \\t]*\\r?$`, 'mu').exec(text)?.[1]
    if (found === undefined) throw new Error(`update check: ${feedUrl} has no ${key}`)
    return found.replaceAll(/^['"]|['"]$/gu, '')
  }
  return { version: value('version'), url: new URL(value('path'), feedUrl).href, sha512: value('sha512') }
}

/**
 * Read the version from an installer's file name.
 * @param name - File name without folders.
 * @param target - Release target that ends the name.
 * @returns The version, or `undefined` for another file.
 */
export function installerVersion(name: string, target: Target): string | undefined {
  const prefix = `${PRODUCT_ARTIFACT_SLUG}-`, suffix = `-${target}.${FEEDS[target].extension}`
  return name.startsWith(prefix) && name.endsWith(suffix) ? name.slice(prefix.length, -suffix.length) : undefined
}

/**
 * Decide from the application's own records whether one version opened.
 * @param journal - JSON lines written since the application was launched.
 * @param version - Version that must have opened.
 * @returns `opened`, `waiting`, or the reason for a failure.
 */
export function openingState(journal: string, version: string): string {
  // The last line may still be incomplete while the application writes it.
  const lines = journal.split('\n').slice(0, -1).filter(line => line !== '')
  for (const line of lines) {
    const record = JSON.parse(line) as { event?: string; version?: string }
    if (record.version !== version) return `version ${String(record.version)} started instead of ${version}`
    if (record.event === 'workspace-failed') return `version ${version} reported that its workspace failed to open`
    if (record.event === 'workspace-ready') return 'opened'
  }
  return 'waiting'
}

/**
 * Download an installer and compare it with the checksum of its feed.
 * @param installer - Address and expected checksum.
 * @param file - Destination path, written only when the checksum matches.
 * @returns Completion of the verified download.
 */
export async function download(installer: PublishedInstaller, file: string): Promise<void> {
  const response = await fetch(installer.url)
  if (!response.ok) throw new Error(`update check: ${installer.url} answered ${String(response.status)}`)
  const content = new Uint8Array(await response.arrayBuffer())
  if (createHash('sha512').update(content).digest('base64') !== installer.sha512) throw new Error(`update check: ${installer.url} does not match the checksum in its feed`)
  writeFileSync(file, content)
}

function run(command: string, args: readonly string[]): void {
  const result = spawnSync(command, args, { stdio: 'inherit', timeout: 300_000 })
  if (result.error !== undefined) throw result.error
  if (result.status !== 0) throw new Error(`update check: ${basename(command)} exited with ${String(result.status ?? result.signal)}`)
}

/**
 * Install one version where the previous one was.
 * @param target - Release target of the installer.
 * @param file - Installer, or update ZIP on macOS.
 * @param folder - Folder that holds the application on Linux and macOS.
 * @param update - Pass the arguments of an in-app update to the Windows installer.
 * @returns The executable that opens the installed version.
 */
export function install(target: Target, file: string, folder: string, update: boolean): string {
  if (target === 'linux-x64') {
    const image = join(folder, `${PRODUCT_ARTIFACT_SLUG}.AppImage`)
    rmSync(image, { force: true })
    copyFileSync(file, image)
    chmodSync(image, 0o755)
    return image
  }
  if (target === 'mac-arm64') {
    const application = join(folder, `${PRODUCT_NAME}.app`)
    rmSync(application, { recursive: true, force: true })
    run('/usr/bin/ditto', ['-x', '-k', file, folder])
    run('/usr/bin/codesign', ['--verify', '--deep', '--strict', application])
    return join(application, 'Contents', 'MacOS', PRODUCT_NAME)
  }
  run(file, update ? ['--updated', '/S'] : ['/S'])
  return join(windowsFolder(), `${PRODUCT_NAME}.exe`)
}

/**
 * Locate the current user's installation on Windows.
 * @returns The application folder, which may not exist.
 */
export function windowsFolder(): string {
  const local = process.env.LOCALAPPDATA
  if (local === undefined) throw new Error('update check: LOCALAPPDATA is not set')
  return join(local, 'Programs', PRODUCT_NAME)
}

async function stop(target: Target, application: ChildProcess, folder: string): Promise<void> {
  if (target === 'win-x64') {
    spawnSync('taskkill', ['/F', '/T', '/PID', String(application.pid)], { stdio: 'ignore' })
  } else {
    application.kill('SIGTERM')
    await delay(3000)
    // Helper processes outlive the main process. Each command line names this check's own folder.
    for (let attempt = 0; attempt < 40; attempt++) {
      if (spawnSync('pkill', ['-KILL', '-f', basename(folder)]).status !== 0) break
      await delay(250)
    }
  }
  await delay(3000)
}

async function open(target: Target, executable: string, version: string, folder: string): Promise<void> {
  if (!existsSync(executable)) throw new Error(`update check: the installer of ${version} left no ${executable}`)
  const journal = join(folder, `journal-${version}`), output = join(folder, `${version}.log`)
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== 'CI' && name !== 'GITHUB_TOKEN'))
  const log = openSync(output, 'a')
  const application = spawn(executable, [], {
    stdio: ['ignore', log, log],
    env: {
      ...inherited, DSH_HOME: join(folder, 'home'), DSH_DESKTOP_UPDATE_JOURNAL_DIR: journal,
      HTTP_PROXY: 'http://127.0.0.1:9', HTTPS_PROXY: 'http://127.0.0.1:9', NO_PROXY: '127.0.0.1,localhost',
      // A build machine has neither FUSE nor the setuid sandbox helper of an installed Linux application.
      ...(target === 'linux-x64' ? { APPIMAGE_EXTRACT_AND_RUN: '1', ELECTRON_DISABLE_SANDBOX: '1', TMPDIR: folder } : {}),
    },
  })
  closeSync(log)
  let failure: Error | undefined
  application.once('error', (error) => { failure = error })
  const running = (): boolean => failure === undefined && application.exitCode === null && application.signalCode === null
  const records = (): string => existsSync(journal)
    ? readdirSync(journal).sort().map(name => readFileSync(join(journal, name), 'utf8')).join('')
    : ''
  try {
    const deadline = Date.now() + 180_000
    let state = openingState(records(), version)
    while (state === 'waiting' && running() && Date.now() < deadline) {
      await delay(1000)
      state = openingState(records(), version)
    }
    if (state === 'waiting') state = running() ? `version ${version} did not open in 180 seconds` : `version ${version} exited before its workspace opened`
    if (state === 'opened') {
      await delay(5000)
      if (!running()) state = `version ${version} closed right after opening`
    }
    if (state !== 'opened') {
      console.error(`--- journal ---\n${records()}\n--- output ---\n${readFileSync(output, 'utf8').slice(-6000)}`)
      throw new Error(`update check: ${state}`, { cause: failure })
    }
    console.log(`update check: version ${version} installed and opened`)
  } finally {
    await stop(target, application, folder)
  }
}

/**
 * Read the installer that the public update feed offers.
 * @param target - Release target.
 * @param origin - Public origin of the download bucket.
 * @returns The published installer.
 */
export async function fetchPublishedInstaller(target: Target, origin: string): Promise<PublishedInstaller> {
  const feedUrl = `${origin}/dsh-desk/feeds/${target}/${FEEDS[target].metadata}`
  const feed = await fetch(feedUrl)
  if (!feed.ok) throw new Error(`update check: ${feedUrl} answered ${String(feed.status)}`)
  return readPublishedInstaller(await feed.text(), feedUrl)
}

/**
 * Find the one built installer of a target.
 * @param target - Release target.
 * @param artifacts - Folder that must hold exactly one installer of the target.
 * @returns Its path and version.
 */
export function findBuiltInstaller(target: Target, artifacts: string): { readonly file: string; readonly version: string } {
  const built = readdirSync(artifacts).flatMap((file) => {
    const version = installerVersion(file, target)
    return version === undefined ? [] : [{ file: resolve(artifacts, file), version }]
  })
  const [next] = built
  if (next === undefined || built.length !== 1) throw new Error(`update check: expected one installer in ${artifacts}, found ${String(built.length)}`)
  return next
}

async function main(): Promise<void> {
  const [name, artifacts] = process.argv.slice(2)
  if (name === undefined || !Object.hasOwn(FEEDS, name) || artifacts === undefined) {
    throw new Error('usage: smoke-installed-update.ts <linux-x64|mac-arm64|win-x64> <folder with the new installer>')
  }
  const target = name as Target
  const origin = process.env.DOWNLOAD_PROD_ORIGIN
  if (origin === undefined || origin === '') throw new Error('update check: DOWNLOAD_PROD_ORIGIN is not set')
  const next = findBuiltInstaller(target, artifacts)
  const published = await fetchPublishedInstaller(target, origin)
  if (published.version === next.version) throw new Error(`update check: ${next.version} is already published`)

  const folder = mkdtempSync(join(tmpdir(), 'dsh-update-'))
  try {
    const file = join(folder, `published.${FEEDS[target].extension}`)
    await download(published, file)
    const applications = join(folder, 'app')
    mkdirSync(applications)
    await open(target, install(target, file, applications, false), published.version, folder)
    await open(target, install(target, next.file, applications, true), next.version, folder)
    console.log(`update check: ${target} goes from ${published.version} to ${next.version} and opens with the same data`)
  } finally {
    const uninstaller = target === 'win-x64' ? join(windowsFolder(), `Uninstall ${PRODUCT_NAME}.exe`) : undefined
    if (uninstaller !== undefined && existsSync(uninstaller)) spawnSync(uninstaller, ['/S'], { stdio: 'inherit', timeout: 120_000 })
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
  }
}

if (import.meta.main) await main()
