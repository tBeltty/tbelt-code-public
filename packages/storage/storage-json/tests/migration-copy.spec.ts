/** Verified copies of an older whole-unit file before a newer version replaces it. */
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { MIGRATION_COPY_DIRECTORY } from '../src/migration-copy.ts'
import { JsonStorageBackend } from '../src/index.ts'

afterEach(() => { vi.useRealTimers() })

const descriptor = (version: number) => ({
  name: 'notes', version, tables: ['t'], hasGlobal: false,
  compatibleVersions: Array.from({ length: version }, (_, older) => older),
})

/** A unit file as an earlier release wrote it; its spacing differs from what this backend writes. */
const older = (version: number, value: string): string =>
  JSON.stringify({ unit: { name: 'notes', version }, global: null, tables: { t: { a: value } } })

async function freshRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-storage-json-copy-'))
  onTestFinished(() => rm(root, { recursive: true, force: true }))
  return root
}

const copies = async (root: string): Promise<string[]> => (await readdir(join(root, MIGRATION_COPY_DIRECTORY))).sort()
const copyText = (root: string, name: string): Promise<string> => readFile(join(root, MIGRATION_COPY_DIRECTORY, name), 'utf8')

/** Open the unit in `version`, write one record, and close it. */
async function upgrade(root: string, version: number, value = 'new'): Promise<void> {
  const backend = new JsonStorageBackend(root)
  try {
    const unit = await backend.kv.open(descriptor(version))
    await unit.putRecord('t', 'b', value)
  } finally {
    await backend.close()
  }
}

describe('copy before a version change', () => {
  it('keeps the exact older bytes owner-only before the first write replaces the file, and copies once', async () => {
    const root = await freshRoot()
    const original = older(2, 'før 😀')
    await writeFile(join(root, 'notes.json'), original)
    const backend = new JsonStorageBackend(root)
    const unit = await backend.kv.open(descriptor(3))
    await unit.loadAll()
    // Reading changes nothing, so it copies nothing.
    await expect(readdir(join(root, MIGRATION_COPY_DIRECTORY))).rejects.toMatchObject({ code: 'ENOENT' })
    await unit.putRecord('t', 'b', 'new')
    await unit.putRecord('t', 'c', 'newer')
    await backend.close()

    const [name, ...rest] = await copies(root)
    expect(rest).toEqual([])
    expect(name).toMatch(/^notes\.\d{8}T\d{9}Z\.v2\.json$/)
    expect(await copyText(root, name!)).toBe(original)
    if (process.platform !== 'win32') {
      expect((await stat(join(root, MIGRATION_COPY_DIRECTORY, name!))).mode & 0o777).toBe(0o600)
      expect((await stat(join(root, MIGRATION_COPY_DIRECTORY))).mode & 0o777).toBe(0o700)
    }
    expect(JSON.parse(await readFile(join(root, 'notes.json'), 'utf8'))).toMatchObject({
      unit: { version: 3 }, tables: { t: { a: 'før 😀', b: 'new', c: 'newer' } },
    })
  })

  it('copies neither a new unit nor one that already has the current version', async () => {
    const root = await freshRoot()
    await upgrade(root, 3)
    await upgrade(root, 3, 'again')
    expect(await readdir(root)).toEqual(['notes.json'])
  })

  it('leaves the older file unchanged and says so while a copy cannot be saved, then upgrades once it can', async () => {
    const root = await freshRoot()
    const original = older(2, 'kept')
    await writeFile(join(root, 'notes.json'), original)
    // A file where the folder belongs refuses every copy, on each platform.
    await writeFile(join(root, MIGRATION_COPY_DIRECTORY), '')
    const backend = new JsonStorageBackend(root)
    const unit = await backend.kv.open(descriptor(3))
    const failure = await unit.putRecord('t', 'b', 'new').then(() => undefined, (error: unknown) => error)
    expect(failure).toMatchObject({ name: 'StorageError', code: 'migration-copy-failed' })
    expect((failure as Error).message).toContain("'notes.json' stays in version 2")
    expect((failure as Error).message).toContain('No data was changed')
    expect(await readFile(join(root, 'notes.json'), 'utf8')).toBe(original)
    expect((await unit.loadAll()).tables['t']).toEqual({ a: 'kept' })

    await rm(join(root, MIGRATION_COPY_DIRECTORY))
    await unit.putRecord('t', 'b', 'new')
    await backend.close()
    expect(await copies(root)).toHaveLength(1)
    expect(JSON.parse(await readFile(join(root, 'notes.json'), 'utf8'))).toMatchObject({ unit: { version: 3 } })
  })

  it('refuses the upgrade when the saved copy does not match the original', async () => {
    const root = await freshRoot()
    const original = older(2, 'kept')
    await writeFile(join(root, 'notes.json'), original)
    vi.resetModules()
    vi.doMock('../src/atomic.ts', async (load) => {
      const actual = await load<typeof import('../src/atomic.ts')>()
      return { ...actual, writeAtomic: (path: string, data: string | Uint8Array) =>
        actual.writeAtomic(path, path.includes(MIGRATION_COPY_DIRECTORY) ? Buffer.from(data as Uint8Array).subarray(1) : data) }
    })
    onTestFinished(() => { vi.doUnmock('../src/atomic.ts'); vi.resetModules() })
    const { JsonStorageBackend: Backend } = await import('../src/index.ts')
    const backend = new Backend(root)
    const unit = await backend.kv.open(descriptor(3))
    await expect(unit.putRecord('t', 'b', 'new')).rejects.toMatchObject({ code: 'migration-copy-failed' })
    await backend.close()
    expect(await readFile(join(root, 'notes.json'), 'utf8')).toBe(original)
    expect(await copies(root)).toEqual([])
  })

  it('writes nothing over a file that another program changed after it was read, and migrates its new content', async () => {
    const root = await freshRoot()
    const file = join(root, 'notes.json')
    await writeFile(file, older(2, 'read'))
    const backend = new JsonStorageBackend(root)
    const unit = await backend.kv.open(descriptor(3))
    const saved = older(2, 'saved meanwhile')
    await writeFile(file, saved)
    for (const attempt of ['b', 'c']) {
      await expect(unit.putRecord('t', attempt, 'new')).rejects.toMatchObject({ name: 'StorageError', code: 'medium-changed' })
    }
    expect(await readFile(file, 'utf8')).toBe(saved)
    await expect(readdir(join(root, MIGRATION_COPY_DIRECTORY))).rejects.toMatchObject({ code: 'ENOENT' })

    expect((await unit.loadAll()).tables['t']).toEqual({ a: 'saved meanwhile' })
    await unit.putRecord('t', 'b', 'new')
    await backend.close()
    const [name] = await copies(root)
    expect(await copyText(root, name!)).toBe(saved)
    expect(JSON.parse(await readFile(file, 'utf8'))).toMatchObject({ unit: { version: 3 }, tables: { t: { a: 'saved meanwhile', b: 'new' } } })
  })

  it('keeps the content of a file that another program changed and then removed, or already migrated', async () => {
    const root = await freshRoot()
    const file = join(root, 'notes.json')
    await writeFile(file, older(2, 'read'))
    const backend = new JsonStorageBackend(root)
    const unit = await backend.kv.open(descriptor(3))
    await writeFile(file, older(2, 'changed'))
    await expect(unit.putRecord('t', 'b', 'new')).rejects.toMatchObject({ code: 'medium-changed' })
    await rm(file)
    expect((await unit.loadAll()).tables['t']).toEqual({ a: 'read' })

    await writeFile(file, older(3, 'migrated elsewhere'))
    await expect(unit.putRecord('t', 'b', 'new')).rejects.toMatchObject({ code: 'medium-changed' })
    expect((await unit.loadAll()).tables['t']).toEqual({ a: 'migrated elsewhere' })
    await unit.putRecord('t', 'b', 'new')
    await backend.close()
    expect(await readdir(root)).toEqual(['notes.json'])
  })

  it('saves the content it read when the older file was removed before the first write', async () => {
    const root = await freshRoot()
    await writeFile(join(root, 'notes.json'), older(2, 'read'))
    const backend = new JsonStorageBackend(root)
    const unit = await backend.kv.open(descriptor(3))
    await rm(join(root, 'notes.json'))
    await unit.putRecord('t', 'b', 'new')
    await backend.close()
    expect(await copies(root)).toHaveLength(1)
    expect(JSON.parse(await readFile(join(root, 'notes.json'), 'utf8'))).toMatchObject({ tables: { t: { a: 'read', b: 'new' } } })
  })

  it('keeps the first copy and the two newest ones, in order even when the clock moves back', async () => {
    const root = await freshRoot()
    await mkdir(join(root, MIGRATION_COPY_DIRECTORY), { mode: 0o700 })
    await writeFile(join(root, MIGRATION_COPY_DIRECTORY, 'other.20200101T000000000Z.v1.json'), 'another unit')
    vi.useFakeTimers({ toFake: ['Date'] })
    for (const [day, value] of [[5, 'first'], [6, 'second'], [4, 'third'], [7, 'fourth']] as const) {
      vi.setSystemTime(new Date(Date.UTC(2027, 0, day)))
      await writeFile(join(root, 'notes.json'), older(2, value))
      await upgrade(root, 3)
    }
    const names = await copies(root)
    expect(names).toHaveLength(4)
    const kept = await Promise.all(names.filter(name => name.startsWith('notes.')).map(name => copyText(root, name)))
    expect(kept.map(text => (JSON.parse(text) as { tables: { t: { a: string } } }).tables.t.a)).toEqual(['first', 'third', 'fourth'])
  })

  it('reuses the last copy when an interrupted upgrade starts again with the same file', async () => {
    const root = await freshRoot()
    const original = older(2, 'same')
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await writeFile(join(root, 'notes.json'), original)
      await upgrade(root, 3)
    }
    expect(await copies(root)).toHaveLength(1)
  })
})
