/**
 * Search index lifecycle: owner-only file creation, an application-id guard
 * against clobbering other databases, and schema initialization.
 * @module @deepseek-ai/dsh-session-search-sqlite/database
 */

import type { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite'
import { mkdir, open } from 'node:fs/promises'
import { dirname } from 'node:path'
import { errorMessage } from '@deepseek-ai/dsh-error'
import { SessionSearchError } from '@deepseek-ai/dsh-session-search'
import { readOne, readRows } from './rows.ts'
import type { SearchSqlFiles } from './sql.ts'

/** Schema version of the disposable FTS5 search database; an index of another version is reset in place. */
const SESSION_SEARCH_SQLITE_SCHEMA_VERSION = 2

/** SQLite `application_id` (`DSHS`) protecting canonical databases from derived resets. */
export const SESSION_SEARCH_SQLITE_APPLICATION_ID = 0x44534853

/** Largest WAL or rollback journal SQLite keeps after a checkpoint or commit: 4 MiB. */
const INDEX_JOURNAL_LIMIT_BYTES = 4 * 1024 * 1024

/** WAL pages between automatic checkpoints: 256 pages of 16 KiB, so a checkpoint keeps the WAL near the journal limit. */
const INDEX_WAL_AUTOCHECKPOINT_PAGES = 256

/** Free pages below which the index keeps its free space for reuse: 256 pages, or 4 MiB. */
const RECLAIM_MIN_FREE_PAGES = 256

/** Share of the file that free pages must reach before the index returns them to the file system: one twentieth. */
const RECLAIM_MIN_FREE_SHARE = 20

/** Free pages one reclaim pass returns at most: 4 MiB, which takes about 16 ms, so a large deletion spreads over paced passes. */
const RECLAIM_PAGES_PER_PASS = 256

/** Supported SQLite journal modes for the derived search database. */
export type SearchJournalMode = 'wal' | 'delete' | 'truncate' | 'persist'

/** Tables of the schema, including the FTS5 shadow tables. */
const OWNED_TABLES = new Set([
  'search_meta',
  'sessions',
  'paths',
  'docs',
  'titles',
  'docs_fts',
  'docs_fts_data',
  'docs_fts_idx',
  'docs_fts_docsize',
  'docs_fts_config',
  'cjk_fts',
  'cjk_fts_data',
  'cjk_fts_idx',
  'cjk_fts_docsize',
  'cjk_fts_config',
  'stored_sessions',
  'writers',
])

async function createOwnerOnlyFile(path: string): Promise<void> {
  // Append mode creates a missing file with owner-only permissions and leaves an existing one unchanged.
  await (await open(path, 'a', 0o600)).close()
}

function listUserTables(db: DatabaseSync, sql: SearchSqlFiles): string[] {
  return readRows(sql.prepare(db, 'db/tables').all(), { name: 'text' }).map(row => row.name)
}

/**
 * Whether the index has every table of the schema and its full-text tables are the ones this package creates.
 * Another program can replace the file with one whose full-text tables use other options or another page size,
 * which SQLite would read with the settings of that file.
 * @param db - index with the current schema version.
 * @param reference - empty in-memory database that receives the packaged schema; closed on return.
 * @param tables - user tables of the index.
 * @param sql - packaged SQL resource reader.
 * @returns whether the index can be used as it is.
 */
function hasPackagedTables(db: DatabaseSync, reference: DatabaseSync, tables: readonly string[], sql: SearchSqlFiles): boolean {
  try {
    if (tables.length !== OWNED_TABLES.size) return false
    reference.exec(sql.text('schema'))
    const definitions = (of: DatabaseSync): string => JSON.stringify(
      readRows(sql.prepare(of, 'db/fts-definitions').all(), { name: 'text', sql: 'text' }).map(row => [row.name, row.sql]),
    )
    return definitions(db) === definitions(reference) && sql.prepare(db, 'db/fts-page-size').all().length === 0
  } finally {
    reference.close()
  }
}

function quoteIdentifier(name: string): string {
  return `"${name.replaceAll('"', '""')}"`
}

/**
 * Open and validate the search index.
 * @param indexPath - dedicated index file path or `:memory:`.
 * @param journalMode - SQLite journal mode for the index.
 * @param sql - packaged SQL resource reader.
 * @param busyTimeoutMs - milliseconds SQLite waits on a concurrent index lock before failing.
 * @returns initialized `DatabaseSync`.
 */
export async function openSearchDatabase(
  indexPath: string,
  journalMode: SearchJournalMode,
  sql: SearchSqlFiles,
  busyTimeoutMs: number,
): Promise<DatabaseSync> {
  if (indexPath !== ':memory:') {
    await mkdir(dirname(indexPath), { recursive: true, mode: 0o700 })
    await createOwnerOnlyFile(indexPath)
  }
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(indexPath)
  try {
    // SQLite accepts an auto-vacuum mode only before the first table exists, so it precedes the schema.
    db.exec(`PRAGMA page_size = 16384; PRAGMA auto_vacuum = INCREMENTAL; PRAGMA busy_timeout = ${busyTimeoutMs};`)
    transaction(db, () => {
      const appId = readOne(db.prepare('PRAGMA application_id').get(), { application_id: 'int' }).application_id
      const version = readOne(db.prepare('PRAGMA user_version').get(), { user_version: 'int' }).user_version
      const tables = listUserTables(db, sql)
      let current = false
      if (appId !== 0 && appId !== SESSION_SEARCH_SQLITE_APPLICATION_ID) {
        throw new SessionSearchError(
          `session-search index at "${indexPath}" belongs to another SQLite application`,
          'SESSION_SEARCH_INDEX_FAILED',
        )
      }
      if (appId === 0 && tables.length > 0) {
        throw new SessionSearchError(
          `session-search index at "${indexPath}" contains unrecognized non-empty tables`,
          'SESSION_SEARCH_INDEX_FAILED',
        )
      }
      if (appId === SESSION_SEARCH_SQLITE_APPLICATION_ID) {
        const unknown = tables.filter(name => !OWNED_TABLES.has(name))
        if (unknown.length > 0) {
          throw new SessionSearchError(
            `session-search index at "${indexPath}" contains foreign tables: ${unknown.join(', ')}`,
            'SESSION_SEARCH_INDEX_FAILED',
          )
        }
        current = version === SESSION_SEARCH_SQLITE_SCHEMA_VERSION && hasPackagedTables(db, new DatabaseSync(':memory:'), tables, sql)
        if (!current) {
          if (tables.includes('writers')) assertNoWriters(db, sql)
          resetDerivedTables(db, sql)
        }
      }
      if (!current) {
        db.exec(`PRAGMA application_id = ${SESSION_SEARCH_SQLITE_APPLICATION_ID}`)
        db.exec(sql.text('schema'))
        db.exec(`PRAGMA user_version = ${SESSION_SEARCH_SQLITE_SCHEMA_VERSION}`)
      }
    })
    db.exec(`PRAGMA journal_mode = ${journalMode.toUpperCase()}; PRAGMA synchronous = NORMAL;`)
    db.exec(`PRAGMA journal_size_limit = ${INDEX_JOURNAL_LIMIT_BYTES}; PRAGMA wal_autocheckpoint = ${INDEX_WAL_AUTOCHECKPOINT_PAGES};`)
    return db
  } catch (error: unknown) {
    db.close()
    if (error instanceof SessionSearchError) throw error
    throw new SessionSearchError(
      `failed to open SQLite session-search index: ${errorMessage(error)}`,
      'SESSION_SEARCH_INDEX_FAILED',
      { cause: error },
    )
  }
}

/**
 * Execute a write statement without converting SQLite's `last_insert_rowid()` to `number`: FTS5 tombstone
 * writes leave internal segment block ids above `Number.MAX_SAFE_INTEGER` on the connection.
 * @param statement - prepared SQLite statement.
 * @param params - bound input values.
 * @returns big-integer write counts and `lastInsertRowid`.
 */
export function runStatement(
  statement: StatementSync,
  ...params: SQLInputValue[]
): { changes: number | bigint; lastInsertRowid: number | bigint } {
  statement.setReadBigInts(true)
  return statement.run(...params)
}

/**
 * Run one write transaction on the derived index, rolling back when `body` throws.
 * @param db - open search database.
 * @param body - synchronous work inside the transaction.
 * @returns the value `body` returned after the commit.
 */
export function transaction<T>(db: DatabaseSync, body: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = body()
    db.exec('COMMIT')
    return result
  } catch (error: unknown) {
    db.exec('ROLLBACK')
    throw error
  }
}

/**
 * Run one write transaction whose deletions overwrite the removed rows with zeros, so a forgotten Session's
 * text does not stay readable in free pages. Call {@link truncateLog} afterwards for the copies in the WAL.
 * @param db - open search database.
 * @param body - synchronous deletions inside the transaction.
 */
export function eraseTransaction(db: DatabaseSync, body: () => void): void {
  db.exec('PRAGMA secure_delete = ON')
  try {
    transaction(db, body)
  } finally {
    // Ordinary writes, such as segment merges of the build, do not pay for overwriting.
    db.exec('PRAGMA secure_delete = OFF')
  }
}

/**
 * Checkpoint the WAL and truncate it, without waiting for readers or other processes.
 * @param db - open search database.
 * @param busyTimeoutMs - the connection's busy timeout, restored afterwards.
 * @returns whether the log is empty; a reader that still uses it leaves it for a later call or the last close.
 */
export function truncateLog(db: DatabaseSync, busyTimeoutMs: number): boolean {
  db.exec('PRAGMA busy_timeout = 0')
  try {
    return readOne(db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get(), { busy: 'int' }).busy === 0
  } catch (_openReader) {
    // SQLITE_LOCKED: a search of this connection is still streaming rows.
    return false
  } finally {
    db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`)
  }
}

/**
 * Return free pages to the file system after deletions, such as forgotten Sessions or a narrower field
 * configuration. The index keeps a small free list for reuse; once free pages reach both
 * {@link RECLAIM_MIN_FREE_PAGES} and one {@link RECLAIM_MIN_FREE_SHARE}th of the file, one call returns at most
 * {@link RECLAIM_PAGES_PER_PASS} of them, so a batch deletion is reclaimed in short paced passes instead of one
 * full rewrite. Call it outside a transaction.
 * @param db - open search database.
 * @returns whether enough free pages remain for another pass.
 */
export function reclaimFreePages(db: DatabaseSync): boolean {
  if (!reclaimable(db)) return false
  db.exec(`PRAGMA incremental_vacuum(${RECLAIM_PAGES_PER_PASS})`)
  return reclaimable(db)
}

function reclaimable(db: DatabaseSync): boolean {
  const free = readOne(db.prepare('PRAGMA freelist_count').get(), { freelist_count: 'int' }).freelist_count
  const pages = readOne(db.prepare('PRAGMA page_count').get(), { page_count: 'int' }).page_count
  return free >= RECLAIM_MIN_FREE_PAGES && free * RECLAIM_MIN_FREE_SHARE >= pages
}

/**
 * Drop and recreate every index table in place when the Session store or the
 * field-indexing options change.
 * @param db - open search database.
 * @param sql - packaged SQL resource reader.
 */
export function rebuildDerivedTables(db: DatabaseSync, sql: SearchSqlFiles): void {
  assertNoWriters(db, sql)
  resetDerivedTables(db, sql)
  db.exec(sql.text('schema'))
  db.exec(`PRAGMA user_version = ${SESSION_SEARCH_SQLITE_SCHEMA_VERSION}`)
}

function assertNoWriters(db: DatabaseSync, sql: SearchSqlFiles): void {
  if (readRows(sql.prepare(db, 'db/writer-pids').all(), { pid: 'int' }).some(row => processRuns(row.pid))) {
    throw new SessionSearchError(
      'another provider is using this index with a different Session store or extraction configuration; stop it or select another indexPath',
      'SESSION_SEARCH_INDEX_FAILED',
    )
  }
}

function resetDerivedTables(db: DatabaseSync, sql: SearchSqlFiles): void {
  // Virtual tables first: dropping one removes its shadow tables.
  for (const name of ['docs_fts', 'cjk_fts']) db.exec(`DROP TABLE IF EXISTS ${name}`)
  for (const name of listUserTables(db, sql)) {
    db.exec(`DROP TABLE IF EXISTS ${quoteIdentifier(name)}`)
  }
}

/**
 * Check whether a recorded index writer still runs on this host.
 * @param pid - process id recorded when the writer opened the index.
 * @returns whether the process exists.
 */
export function processRuns(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error: unknown) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}
