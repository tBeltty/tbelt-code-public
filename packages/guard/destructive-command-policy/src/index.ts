/**
 * Package entry point. Re-exports the pure classifier only — no Cordis
 * `name`/`inject`/`apply` wiring yet. Hooking `tools/pre-execute` through
 * `ctx.approval` is a separate task (P3-T2) so classification correctness can
 * be reviewed and tested in isolation from plumbing.
 *
 * @module @deepseek-ai/dsh-destructive-command-policy
 */

export { joinBashLines, readBash } from './bash.ts'
export * from './classify.ts'
export { powerShellSegments } from './powershell-policy.ts'
export { tokenizeShellLine } from './tokenize.ts'
export type { ShellToken } from './tokenize.ts'
export type { BashCommand, ClassifiedCommand, DestructiveClassification } from './types.ts'
