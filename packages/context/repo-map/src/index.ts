/**
 * `@deepseek-ai/dsh-repo-map` — pure repo-map building blocks (`.gitignore`-aware
 * directory traversal in {@link walk.ts}; Tree-sitter parsing and flat
 * per-file symbol extraction in {@link tree-sitter.ts}, {@link symbols.ts},
 * {@link extract.ts}) plus the Cordis plugin that consumes them:
 * `ctx.repoMap` ({@link plugin.ts}) composes a budget-bounded, naive-v1 flat
 * symbol map and injects it as durable context on `agent/pre-step`,
 * recomputing only the files a successful mutating tool call touches. This
 * module's default export is the `RepoMap` service plugin.
 * @module @deepseek-ai/dsh-repo-map
 */

export { RepoWalkError } from './walk.ts'
export type { RepoWalkErrorCode, WalkOptions } from './walk.ts'
export type { ParsedFile, ParseSkipped } from './tree-sitter.ts'
export type {
  RepoMapDiagnosticReason,
  RepoMapFileResult,
  RepoMapLanguage,
  RepoMapSymbol,
  RepoMapSymbolKind,
} from './types.ts'
export type { RankedFile } from './render.ts'
export { RepoMap, RepoMapError } from './plugin.ts'
export type { Config, RepoMapErrorCode } from './plugin.ts'

export { RepoMap as default } from './plugin.ts'
