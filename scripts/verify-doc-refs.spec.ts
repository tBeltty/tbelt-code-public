import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isBrokenDocReference } from './verify-doc-refs.ts'

describe('documentation references in source comments', () => {
  let root = ''
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'dsh-doc-refs-'))
    mkdirSync(join(root, 'docs'))
    writeFileSync(join(root, 'docs/present.md'), '')
  })
  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  it('accepts an existing document and rejects a missing one', () => {
    expect(isBrokenDocReference(root, 'docs/present.md')).toBe(false)
    expect(isBrokenDocReference(root, 'docs/missing.md')).toBe(true)
  })

  it('checks a decision record only where the repository holds the records', () => {
    const record = 'docs/decisions/archived/record.md'
    expect(isBrokenDocReference(root, record)).toBe(false)
    mkdirSync(join(root, 'docs/decisions/archived'), { recursive: true })
    expect(isBrokenDocReference(root, record)).toBe(true)
    writeFileSync(join(root, record), '')
    expect(isBrokenDocReference(root, record)).toBe(false)
  })
})
