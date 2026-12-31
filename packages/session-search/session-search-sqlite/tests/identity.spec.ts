/** Ownership of a search index across provider instances. @module */
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ids, jsonlStore, turns } from './fixtures.ts'

describe('index ownership', () => {
  it('retries release of a locked writer registration after concurrent closes fail', async () => {
    const s = await jsonlStore()
    const search = await s.mount()
    await ids(search, { query: 'start' })
    const locker = new DatabaseSync(join(s.root, 'index.sqlite'))
    try {
      locker.exec('BEGIN IMMEDIATE')
      const outcomes = await Promise.allSettled([search.close(), search.close()])
      expect(outcomes.map(outcome => outcome.status)).toEqual(['rejected', 'rejected'])
    } finally {
      locker.exec('ROLLBACK')
      locker.close()
    }
    await search.close()
    const next = await s.mount({ maxMessageBytes: 6 })
    expect(await ids(next, { query: 'start' })).toEqual([])
  }, 15_000)

  it.each([
    {
      change: 'another tokenizer',
      sql: `
        DROP TABLE docs_fts;
        CREATE VIRTUAL TABLE docs_fts USING fts5(text, content = '', contentless_delete = 1, detail = 'none', tokenize = 'unicode61')
      `,
    },
    {
      change: 'positions',
      sql: `
        DROP TABLE cjk_fts;
        CREATE VIRTUAL TABLE cjk_fts USING fts5(grams, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 0')
      `,
    },
    { change: 'another page size', sql: 'INSERT INTO docs_fts(docs_fts, rank) VALUES (\'pgsz\', 65536)' },
    { change: 'another page size under an uppercase key', sql: 'INSERT INTO cjk_fts(cjk_fts, rank) VALUES (\'PGSZ\', 65536)' },
    { change: 'a missing table', sql: 'DROP TABLE cjk_fts' },
  ])('rebuilds an index whose full-text tables have $change', async ({ sql }) => {
    const s = await jsonlStore()
    await s.store('a', turns(0, 'needle'))
    const first = await s.mount()
    expect(await ids(first, { query: 'needle' })).toEqual(['a'])
    await first.close()
    const path = join(s.root, 'index.sqlite')
    const definitions = (): unknown[] => {
      const index = new DatabaseSync(path)
      try {
        return [
          index.prepare('SELECT name, sql FROM sqlite_master WHERE name IN (\'docs_fts\', \'cjk_fts\') ORDER BY name').all(),
          index.prepare(`
            SELECT k, v FROM docs_fts_config WHERE k = 'pgsz' COLLATE NOCASE
            UNION ALL SELECT k, v FROM cjk_fts_config WHERE k = 'pgsz' COLLATE NOCASE
          `).all(),
        ]
      } finally {
        index.close()
      }
    }
    const packaged = definitions()
    const index = new DatabaseSync(path)
    try { index.exec(sql) } finally { index.close() }

    const second = await s.mount()
    expect(await ids(second, { query: 'needle' })).toEqual(['a'])
    await second.close()
    expect(definitions()).toEqual(packaged)
  })

  it('keeps an index whose full-text tables are the packaged ones', async () => {
    const s = await jsonlStore()
    await s.store('a', turns(0, 'needle'))
    const first = await s.mount()
    expect(await ids(first, { query: 'needle' })).toEqual(['a'])
    await first.close()
    const path = join(s.root, 'index.sqlite')
    const index = new DatabaseSync(path)
    try { index.exec('CREATE INDEX kept_marker ON titles (doc_id)') } finally { index.close() }
    const second = await s.mount()
    expect(await ids(second, { query: 'needle' })).toEqual(['a'])
    await second.close()
    const reopened = new DatabaseSync(path)
    try {
      expect(reopened.prepare('SELECT name FROM sqlite_master WHERE name = \'kept_marker\'').all()).toHaveLength(1)
    } finally {
      reopened.close()
    }
  })

  it('preserves an older schema while it has a running writer and recovers after that process exits', async () => {
    const s = await jsonlStore()
    const index = new DatabaseSync(join(s.root, 'index.sqlite'))
    try {
      index.exec('PRAGMA application_id = 0x44534853; PRAGMA user_version = 1; CREATE TABLE writers (instance TEXT PRIMARY KEY, pid INTEGER NOT NULL)')
      index.prepare("INSERT INTO writers VALUES ('old', ?)").run(process.pid)
      const search = await s.mount()
      await expect(search.search({ query: 'needle' })).rejects.toMatchObject({ code: 'SESSION_SEARCH_INDEX_FAILED' })
      expect(index.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 })
      index.prepare('UPDATE writers SET pid = ?').run(2 ** 31 - 1)
      expect(await ids(search, { query: 'needle' })).toEqual([])
      expect(index.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 })
    } finally {
      index.close()
    }
  })

  it('refuses to rebuild an index while another provider uses incompatible extraction options', async () => {
    const s = await jsonlStore()
    await s.store('a', turns(0, 'needle'))
    const short = await s.mount({ maxMessageBytes: 6 })
    expect(await ids(short, { query: 'needle' })).toEqual(['a'])
    const full = await s.mount({ maxMessageBytes: 0 })
    await expect(full.search({ query: 'needle' })).rejects.toMatchObject({ code: 'SESSION_SEARCH_INDEX_FAILED' })
    await s.append('a', turns(6, 'longer lantern'))
    expect(await ids(short, { query: 'lantern' })).toEqual([])
    await short.close()
    expect(await ids(full, { query: 'lantern' })).toEqual(['a'])
  })
})
