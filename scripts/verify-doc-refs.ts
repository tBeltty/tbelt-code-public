/**
 * Verify root-relative documentation paths in repo-authored TypeScript. The
 * textual scan covers `docs/*.md` and `docs/decisions/*.md`, requires the
 * extension, checks matching string literals too, and excludes built
 * declarations and vendored source. `--require-instructions` fails when the
 * decision records are absent instead of skipping the references into them.
 */

import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findReferenceViolations, uniqueRepoFiles } from './repo-files.ts'

const root = resolve(import.meta.dirname, '..')

/** Repo-authored TypeScript that may cite docs in comments. */
const PATTERNS = ['packages/**/*.ts']

/** Paths excluded from the scan: built output and vendored upstream source. */
const isExcluded = (p: string): boolean =>
  p.includes('/lib/') || p.endsWith('.d.ts') || p.startsWith('vendor/')

/** A non-first `lib` segment puts `/lib/` in every path below the directory, so the walker skips it. */
const isExcludedDirectory = (dir: string): boolean => dir.split('/').slice(1).includes('lib')

/** Root-relative Markdown path token, excluding trailing prose. */
const DOC_REF = /(?:\bdocs|\.agents\/notes)\/[A-Za-z0-9._/-]+\.md/g

/** The decision records that source comments cite; the public repository omits the whole directory. */
const DECISION_RECORDS = 'docs/decisions'

/**
 * Whether a documentation reference names a missing file. A repository without the decision records cannot check a
 * reference into them, so only a repository that has the directory rejects one.
 * @param repoRoot - absolute repository root.
 * @param ref - root-relative Markdown path.
 * @returns true when the reference is broken.
 */
export function isBrokenDocReference(repoRoot: string, ref: string): boolean {
  if (existsSync(resolve(repoRoot, ref))) return false
  return !ref.startsWith(`${DECISION_RECORDS}/`) || existsSync(resolve(repoRoot, DECISION_RECORDS))
}

const invokedPath = process.argv[1]
if (invokedPath !== undefined && import.meta.url === pathToFileURL(resolve(invokedPath)).href) {
  if (process.argv.includes('--require-instructions') && !existsSync(resolve(root, DECISION_RECORDS))) {
    throw new Error(`verify-doc-refs: ${DECISION_RECORDS} is missing`)
  }
  const files = uniqueRepoFiles(root, PATTERNS, isExcluded, isExcludedDirectory)
  const violations = files.flatMap(file =>
    findReferenceViolations(root, file.abs, DOC_REF, ref => ref, ref => isBrokenDocReference(root, ref)))
  if (violations.length === 0) {
    console.log(`verify-doc-refs: ${files.length} file(s) checked, all documentation references resolve.`)
  } else {
    console.error('verify-doc-refs: broken documentation references found in source comments (target does not exist):')
    for (const violation of violations) console.error(`  ${violation.file}:${violation.line}  ${violation.ref}`)
    process.exitCode = 1
  }
}
