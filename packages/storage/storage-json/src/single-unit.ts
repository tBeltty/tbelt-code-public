/**
 * Publishes the entire unit atomically once per operation, including batch deletion. Callers must
 * serialize writes through the domain.
 * @see [File formats](../README.md#file-formats)
 * @module @deepseek-ai/dsh-storage-json/src/single-unit
 */

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { StorageError } from '@deepseek-ai/dsh-storage'
import type { KvUnit, KvUnitDescriptor } from '@deepseek-ai/dsh-storage'
import { writeAtomic } from './atomic.ts'
import { parse, serialize } from './format.ts'
import type { UnitState } from './format.ts'
import { copyBeforeMigration } from './migration-copy.ts'

/**
 * Open (load or lazily create) one `single`-layout unit under `root`: the
 * unit file is `<root>/<name>.json`.
 * @param descriptor - Static identity and shape of the unit.
 * @param root - Absolute backend root directory.
 * @param onClose - Backend callback releasing the unit's open-slot.
 * @returns the opened unit.
 */
export async function openSingleUnit(
  descriptor: KvUnitDescriptor,
  root: string,
  onClose: () => void,
): Promise<KvUnit> {
  const path = join(root, `${descriptor.name}.json`)
  // Missing file = empty unit; materialization defers to the first write.
  const bytes = await readIfPresent(path)
  const state: UnitState =
    bytes === undefined
      ? {
        version: descriptor.version,
        global: null,
        tables: new Map(descriptor.tables.map(table => [table, new Map<string, unknown>()])),
      }
      : parse(bytes.toString('utf8'), descriptor)
  // Opening leaves the file untouched; the next atomic publish uses the current stamp, after a copy of an older file.
  const storedVersion = state.version
  state.version = descriptor.version
  const older = bytes === undefined || storedVersion === descriptor.version ? undefined : { version: storedVersion, bytes }
  return new SingleJsonUnit(descriptor, root, path, state, older, onClose)
}

/** Content of a file, or `undefined` when it does not exist. */
async function readIfPresent(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

/** The file of an older version that the unit holds in memory and has not replaced yet. */
interface OlderFile {
  readonly version: number
  readonly bytes: Buffer
}

class SingleJsonUnit implements KvUnit {
  private closed = false
  /** In-flight publishes; close() drains them before releasing the unit. */
  private readonly inFlight = new Set<Promise<void>>()
  /** Set when another program changed the older file; loadAll() reads it again before anything is written. */
  private changed = false

  constructor(
    private readonly descriptor: KvUnitDescriptor,
    private readonly root: string,
    private readonly path: string,
    private readonly state: UnitState,
    /** Cleared once a publish replaced that file. */
    private older: OlderFile | undefined,
    private readonly onClose: () => void,
  ) {}

  async loadAll(): Promise<{ tables: Record<string, Record<string, unknown>>; global: unknown }> {
    this.assertOpen()
    if (this.changed) await this.readAgain()
    const tables: Record<string, Record<string, unknown>> = {}
    for (const [table, records] of this.state.tables) {
      tables[table] = Object.fromEntries(records)
    }
    return { tables, global: this.state.global }
  }

  async putRecord(table: string, key: string, value: unknown): Promise<void> {
    this.assertOpen()
    const records = this.records(table)
    const hadKey = records.has(key)
    const previous = records.get(key)
    records.set(key, value)
    // Roll back on a failed publish: memory is authoritative, so a rejected
    // write must not survive in memory (or ride along with the next publish).
    await this.publish().catch((error: unknown) => {
      if (hadKey) records.set(key, previous)
      else records.delete(key)
      throw error
    })
  }

  deleteRecord(table: string, key: string): Promise<void> {
    return this.deleteRecords(table, [key])
  }

  async deleteRecords(table: string, keys: readonly string[]): Promise<void> {
    this.assertOpen()
    const records = this.records(table)
    const removed = new Map<string, unknown>()
    for (const key of new Set(keys)) {
      if (!records.has(key)) continue
      removed.set(key, records.get(key))
      records.delete(key)
    }
    if (removed.size === 0) return
    // One atomic publish applies the whole batch; a failed publish restores
    // every removed entry so memory and the medium stay together.
    await this.publish().catch((error: unknown) => {
      for (const [key, value] of removed) records.set(key, value)
      throw error
    })
  }

  async setGlobal(value: unknown): Promise<void> {
    this.assertOpen()
    if (!this.descriptor.hasGlobal) {
      throw new Error(`unit '${this.descriptor.name}' does not declare a global slot`)
    }
    const previous = this.state.global
    this.state.global = value
    await this.publish().catch((error: unknown) => {
      this.state.global = previous
      throw error
    })
  }

  /* jscpd:ignore-start -- the two unit classes are standalone; the drain/guard lifecycle mirrors the shared KvUnit contract */
  async close(): Promise<void> {
    if (this.closed) {
      await Promise.allSettled(this.inFlight)
      return
    }
    this.closed = true
    await Promise.allSettled(this.inFlight)
    this.onClose()
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new StorageError('closed', `unit '${this.descriptor.name}' is closed`)
    }
  }
  /* jscpd:ignore-end */

  private records(table: string): Map<string, unknown> {
    const records = this.state.tables.get(table)
    if (!records) {
      throw new Error(`unit '${this.descriptor.name}' does not declare table '${table}'`)
    }
    return records
  }

  /** Replace the file, first keeping a verified copy of an older version; without that copy the file stays as it is. */
  private async replace(text: string): Promise<void> {
    if (this.older !== undefined) {
      await this.requireUnchanged(this.older)
      await copyBeforeMigration(this.root, this.descriptor.name, this.older.version, this.descriptor.version, this.older.bytes)
      // Saving the copy takes time in which the other program can write again.
      await this.requireUnchanged(this.older)
    }
    await writeAtomic(this.path, text)
    this.older = undefined
  }

  /** The release that wrote the older file can still be running and saving to it. */
  private async requireUnchanged(older: OlderFile): Promise<void> {
    if (!this.changed) {
      const bytes = await readIfPresent(this.path)
      // A removed file leaves nothing newer to keep, so the content in memory is saved.
      if (bytes === undefined || bytes.equals(older.bytes)) return
      this.changed = true
    }
    throw new StorageError(
      'medium-changed',
      `'${this.descriptor.name}.json' was changed by another program after it was read. Nothing was written; read it again before writing.`,
    )
  }

  private async readAgain(): Promise<void> {
    const bytes = await readIfPresent(this.path)
    if (bytes !== undefined) {
      const { version, global, tables } = parse(bytes.toString('utf8'), this.descriptor)
      this.state.global = global
      this.state.tables = tables
      this.older = version === this.descriptor.version ? undefined : { version, bytes }
    }
    this.changed = false
  }

  private async publish(): Promise<void> {
    const text = serialize(this.descriptor.name, this.state)
    const write = this.replace(text)
    this.inFlight.add(write)
    // Swallow only on the tracking branch: the caller still awaits `write`
    // itself, so rejections stay observed exactly once.
    write.catch(() => {}).finally(() => this.inFlight.delete(write))
    return write
  }
}
