/** Extract a ZIP archive into a directory, keeping every file and symbolic link inside it. */

import { on } from 'node:events'
import { createWriteStream } from 'node:fs'
import { mkdir, realpath, rm, symlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Readable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { pipeline } from 'node:stream/promises'
import { open, type Entry, type ZipFile } from 'yauzl'

/** Above the unpacked size of the largest pinned archive, the Electron distribution. */
const MAXIMUM_BYTES = 2 ** 30
const FILE_TYPE = 0o170000
const DIRECTORY = 0o040000
const SYMBOLIC_LINK = 0o120000

/** Destination and checks for one archive. */
export interface ExtractZipOptions {
  /** Absolute destination; created when missing. Its existing contents are trusted. */
  readonly dir: string
  /** Runs before each entry is written; a throw stops the extraction. */
  readonly onEntry?: (entry: { readonly fileName: string }) => void
  /** Limit for the total unpacked bytes. Defaults to 1 GiB. */
  readonly maximumBytes?: number
}

interface Link { readonly path: string; readonly target: string }

function openArchive(archive: string): Promise<ZipFile> {
  return new Promise((accept, reject) => {
    // yauzl rejects absolute names, `..` segments and, with strictFileNames, backslashes. It also rejects an entry
    // whose data does not have the declared size, so the declared sizes are enough for the byte limit.
    open(archive, { lazyEntries: true, autoClose: false, strictFileNames: true }, (error, zip) => {
      if (error === null) accept(zip)
      else reject(error)
    })
  })
}

function openContent(zip: ZipFile, entry: Entry): Promise<Readable> {
  return new Promise((accept, reject) => {
    zip.openReadStream(entry, (error, stream) => {
      if (error === null) accept(stream)
      else reject(error)
    })
  })
}

function isInside(root: string, path: string): boolean {
  const fromRoot = relative(root, path)
  return fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot)
}

function isDirectory(entry: Entry, mode: number): boolean {
  if ((mode & FILE_TYPE) === DIRECTORY || entry.fileName.endsWith('/')) return true
  // Archives made on DOS record a directory only in the DOS attribute.
  return entry.versionMadeBy >> 8 === 0 && entry.externalFileAttributes === 16
}

/** Create the links after every file, so no file is written through one. */
async function createLinks(root: string, links: readonly Link[]): Promise<void> {
  const created: string[] = []
  try {
    for (const { path, target } of links) {
      if (isAbsolute(target) || !isInside(root, resolve(dirname(path), target))) {
        throw new Error(`extract zip: link leaves the destination: ${path}`)
      }
      await symlink(target, path)
      created.push(path)
    }
    // A target that passes through another link can still leave the destination.
    for (const path of created) {
      if (!isInside(root, await realpath(path))) throw new Error(`extract zip: link leaves the destination: ${path}`)
    }
  } catch (error) {
    for (const path of created) await rm(path, { force: true })
    throw error
  }
}

/**
 * Extract every entry with its permission bits. A failure leaves the files already written.
 * @param archive - ZIP file path.
 * @param options - Destination, entry check and byte limit.
 * @returns Resolves after the files and links exist. Rejects an entry name that leaves the destination, a repeated
 * name, a link whose target is missing or outside the destination, and an archive over the byte limit.
 */
export async function extractZip(archive: string, options: ExtractZipOptions): Promise<void> {
  const { dir, onEntry, maximumBytes = MAXIMUM_BYTES } = options
  if (!isAbsolute(dir)) throw new Error('extract zip: the destination must be absolute')
  await mkdir(dir, { recursive: true })
  const root = await realpath(dir)
  const zip = await openArchive(archive)
  try {
    const paths = new Set<string>()
    const links: Link[] = []
    let bytes = 0
    const entries = on(zip, 'entry', { close: ['end'] }) as AsyncIterable<[Entry]>
    zip.readEntry()
    for await (const [entry] of entries) {
      const { fileName } = entry
      onEntry?.(entry)
      if (fileName.includes('\0')) throw new Error('extract zip: entry name has a null byte')
      bytes += entry.uncompressedSize
      if (bytes > maximumBytes) throw new Error(`extract zip: archive unpacks to more than ${maximumBytes} bytes`)
      const path = join(root, fileName)
      const mode = entry.externalFileAttributes >>> 16
      if (isDirectory(entry, mode)) {
        await mkdir(path, { recursive: true, mode: mode === 0 ? 0o755 : mode & 0o777 })
      } else {
        if (paths.has(path)) throw new Error(`extract zip: repeated entry: ${fileName}`)
        paths.add(path)
        await mkdir(dirname(path), { recursive: true })
        const isLink = (mode & FILE_TYPE) === SYMBOLIC_LINK
        // Replace an earlier file instead of writing through it, in case it is a link.
        if (!isLink) await rm(path, { force: true })
        // The stream starts to read at once, so its consumer must attach before any other wait.
        const content = await openContent(zip, entry)
        if (isLink) links.push({ path, target: await text(content) })
        else await pipeline(content, createWriteStream(path, { flags: 'wx', mode: mode === 0 ? 0o644 : mode & 0o777 }))
      }
      zip.readEntry()
    }
    await createLinks(root, links)
  } finally {
    zip.close()
  }
}
