/**
 * Copies of whole-unit files taken before a newer version first replaces them, so a person can return to the
 * release that wrote them.
 * @see [Copies before a version change](../README.md#copies-before-a-version-change)
 * @module @deepseek-ai/dsh-storage-json/src/migration-copy
 */

import { mkdir, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { StorageError } from '@deepseek-ai/dsh-storage'
import { writeAtomic } from './atomic.ts'

/** Directory of the copies under the backend root; `-` keeps it apart from every unit name. */
export const MIGRATION_COPY_DIRECTORY = 'migration-copies'

/** Newest copies of one unit that stay beside its first one. */
const RECENT_COPIES = 2

/**
 * Save the bytes of a unit file and read them back before the unit is rewritten in a newer version. Afterwards the
 * unit's first copy and its {@link RECENT_COPIES} newest ones remain.
 * @param root - Absolute backend root directory.
 * @param unit - Unit name.
 * @param storedVersion - Version the file holds.
 * @param nextVersion - Version the unit is about to be written in.
 * @param bytes - Content the unit was opened from.
 * @returns the absolute path of the verified copy.
 * @throws StorageError `migration-copy-failed` when the copy cannot be written or does not match; the unit file is unchanged.
 */
export async function copyBeforeMigration(
  root: string, unit: string, storedVersion: number, nextVersion: number, bytes: Uint8Array,
): Promise<string> {
  const directory = join(root, MIGRATION_COPY_DIRECTORY)
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const copies = await listCopies(directory, unit)
    const last = copies.at(-1)
    // An interrupted or failed rewrite repeats with the same content; its copy already exists.
    if (last !== undefined && (await readFile(join(directory, last))).equals(bytes)) return join(directory, last)
    const name = copyName(unit, storedVersion, copies)
    const path = join(directory, name)
    await writeAtomic(path, bytes)
    if (!(await readFile(path)).equals(bytes)) {
      await rm(path, { force: true })
      throw /* plain-error: the cause of the coded StorageError below */ new Error(`the copy at ${path} does not match the original`)
    }
    // The first copy holds the data from before any migration; it is never removed.
    const removable = [...copies, name].slice(1, -RECENT_COPIES)
    // An old copy that cannot be removed only takes space, so it does not stop the update.
    await Promise.allSettled(removable.map(old => rm(join(directory, old), { force: true })))
    return path
  } catch (error) {
    throw new StorageError(
      'migration-copy-failed',
      `'${unit}.json' stays in version ${storedVersion}: updating it to version ${nextVersion} needs a verified copy in ${directory}, `
      + `and that copy failed (${error instanceof Error ? error.message : String(error)}). No data was changed. `
      + 'Free disk space or allow writing to that folder, then start again.',
      { cause: error },
    )
  }
}

/** Copies of one unit, oldest first: the name starts with the UTC time after the unit's own prefix. */
async function listCopies(directory: string, unit: string): Promise<string[]> {
  return (await readdir(directory)).filter(name => name.startsWith(`${unit}.`) && name.endsWith('.json')).sort()
}

/** A name that sorts after every existing copy, also when the clock moved back since the last one. */
function copyName(unit: string, storedVersion: number, copies: readonly string[]): string {
  const stamp = new Date().toISOString().replaceAll(/[-:.]/g, '')
  const last = copies.at(-1)?.split('.')[1] ?? ''
  return `${unit}.${stamp > last ? stamp : `${last}x`}.v${storedVersion}.json`
}
