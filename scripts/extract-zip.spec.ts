/** Extraction keeps names, permission bits and links, and refuses an entry that would write outside the destination. */

import { existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync, type Zippable } from 'fflate'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { extractZip, type ExtractZipOptions } from './extract-zip.ts'

let root: string
let dir: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'extract-zip-')))
  dir = join(root, 'out')
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

function unix(content: string, mode: number): Zippable[string] {
  return [strToU8(content), { os: 3, attrs: mode * 0x10000 }]
}
const file = (content: string): Zippable[string] => unix(content, 0o100644)
const link = (target: string): Zippable[string] => unix(target, 0o120777)

/** Rewrite same-length names, for archives that no ZIP writer produces. */
function rename(archive: Uint8Array, from: string, to: string): Uint8Array {
  const bytes = Buffer.from(archive)
  expect(Buffer.byteLength(from)).toBe(Buffer.byteLength(to))
  let replaced = 0
  for (let at = bytes.indexOf(from); at !== -1; at = bytes.indexOf(from, at + 1)) {
    bytes.write(to, at)
    replaced++
  }
  // The local header and the central directory each hold the name.
  expect(replaced).toBe(2)
  return bytes
}

async function extract(archive: Uint8Array, options: Omit<ExtractZipOptions, 'dir'> = {}): Promise<void> {
  const path = join(root, 'archive.zip')
  await writeFile(path, archive)
  await extractZip(path, { dir, ...options })
}

it('writes files and directories and reports each entry', async () => {
  const names: string[] = []
  await extract(zipSync({ 'empty/': unix('', 0o040755), 'a/b/data.txt': file('data'), 'plain.txt': strToU8('plain') }),
    { onEntry: ({ fileName }) => { names.push(fileName) } })
  expect(names).toEqual(['empty/', 'a/b/data.txt', 'plain.txt'])
  expect((await stat(join(dir, 'empty'))).isDirectory()).toBe(true)
  expect(await readFile(join(dir, 'a/b/data.txt'), 'utf8')).toBe('data')
  expect(await readFile(join(dir, 'plain.txt'), 'utf8')).toBe('plain')
})

it('stops at the entry its caller refuses', async () => {
  await expect(extract(zipSync({ 'first.txt': file('1'), 'second.txt': file('2') }),
    { onEntry: ({ fileName }) => { if (fileName === 'second.txt') throw new Error('refused') } })).rejects.toThrow('refused')
  expect(await readdir(dir)).toEqual(['first.txt'])
})

it('replaces a file that an earlier archive wrote', async () => {
  await extract(zipSync({ 'shared.txt': file('first') }))
  await extract(zipSync({ 'shared.txt': file('second') }))
  expect(await readFile(join(dir, 'shared.txt'), 'utf8')).toBe('second')
})

// Windows has no POSIX permission bits, and creating a link there needs a privilege.
it.skipIf(process.platform === 'win32')('keeps permission bits and links between entries', async () => {
  await extract(zipSync({ 'Current': link('A'), 'A/tool': unix('run', 0o100755), 'tool': link('Current/tool') }))
  expect((await stat(join(dir, 'A/tool'))).mode & 0o777).toBe(0o755)
  expect(await readlink(join(dir, 'Current'))).toBe('A')
  expect(await realpath(join(dir, 'tool'))).toBe(join(dir, 'A/tool'))
})

it.each([
  ['a parent segment', '../escaped.txt', 'invalid relative path'],
  ['an inner parent segment', 'a/../../escaped.txt', 'invalid relative path'],
  ['an absolute path', '/escaped.txt', 'absolute path'],
  ['a drive letter', 'C:/escaped.txt', 'absolute path'],
  ['a backslash', '..\\escaped.txt', 'invalid characters'],
  ['a null byte', 'escaped\0.txt', 'null byte'],
])('rejects a name with %s', async (_label, name, message) => {
  await expect(extract(zipSync({ [name]: file('x') }))).rejects.toThrow(message)
  expect(await readdir(dir)).toEqual([])
  expect(existsSync(join(root, 'escaped.txt'))).toBe(false)
})

it.each([
  ['a relative target', '../outside'],
  ['an absolute target', '/outside'],
])('rejects a link that leaves the destination through %s', async (_label, target) => {
  await mkdir(join(root, 'outside'))
  await expect(extract(zipSync({ escape: link(target) }))).rejects.toThrow('link leaves the destination')
  await expect(lstat(join(dir, 'escape'))).rejects.toThrow('ENOENT')
})

it.skipIf(process.platform === 'win32')('rejects a link that leaves the destination through another link', async () => {
  // Read as text, `a/up/..` is `a`; followed on disk, `a/up` is the destination and `..` is its parent.
  await expect(extract(zipSync({ 'a/up': link('..'), 'escape': link('a/up/..') }))).rejects.toThrow('link leaves the destination')
  await expect(lstat(join(dir, 'escape'))).rejects.toThrow('ENOENT')
  await expect(lstat(join(dir, 'a/up'))).rejects.toThrow('ENOENT')
})

it('does not write a file through a link of the same archive', async () => {
  await mkdir(join(root, 'outside'))
  await expect(extract(zipSync({ 'escape': link('../outside'), 'escape/file.txt': file('x') }))).rejects.toThrow()
  expect(await readdir(join(root, 'outside'))).toEqual([])
})

it('rejects a file that repeats the name of a link', async () => {
  await writeFile(join(root, 'outside.txt'), 'original')
  const archive = rename(zipSync({ one: link('../outside.txt'), two: file('replaced') }), 'two', 'one')
  await expect(extract(archive)).rejects.toThrow('repeated entry: one')
  expect(await readFile(join(root, 'outside.txt'), 'utf8')).toBe('original')
})

it('rejects an archive that unpacks to more than the byte limit', async () => {
  const zeros = new Uint8Array(64 * 1024)
  const archive = zipSync({ 'a.bin': zeros, 'b.bin': zeros })
  expect(archive.byteLength).toBeLessThan(1024)
  await expect(extract(archive, { maximumBytes: 100 * 1024 })).rejects.toThrow('unpacks to more than 102400 bytes')
  await extract(archive, { maximumBytes: 128 * 1024 })
})

it('rejects content larger than its declared size', async () => {
  const bytes = Buffer.from(zipSync({ 'a.bin': new Uint8Array(64 * 1024) }))
  // Uncompressed size fields: offset 22 of the local header and offset 24 of the central directory record.
  bytes.writeUInt32LE(16, 22)
  bytes.writeUInt32LE(16, bytes.indexOf(Buffer.from([0x50, 0x4b, 1, 2])) + 24)
  await expect(extract(bytes, { maximumBytes: 1024 })).rejects.toThrow('too many bytes')
})

it('requires an absolute destination', async () => {
  await expect(extractZip('archive.zip', { dir: 'relative' })).rejects.toThrow('must be absolute')
})
