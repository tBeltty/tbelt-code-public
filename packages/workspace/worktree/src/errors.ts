/**
 * Failures worktree operations report to their callers.
 * @module @deepseek-ai/dsh-worktree/errors
 */

import { HarnessError } from '@deepseek-ai/dsh-error'

/** Machine-routable worktree service failures; each code names one caller action. */
export type WorktreeServiceErrorCode =
  /** git cannot run on this host; install it before retrying. */
  | 'WORKTREE_GIT_UNAVAILABLE'
  /** The path cannot host worktrees; choose a repository with a checkout. */
  | 'WORKTREE_NOT_A_REPOSITORY'
  /** The path is not a linked worktree; removal is refused. */
  | 'WORKTREE_NOT_LINKED'
  /** Removal would lose uncommitted work; commit it or force the removal. */
  | 'WORKTREE_DIRTY'
  /** The worktree is locked; unlock it before removal. */
  | 'WORKTREE_LOCKED'
  /** A git or helper command exited nonzero; the message carries its stderr. */
  | 'WORKTREE_COMMAND_FAILED'
  /** A git command exceeded the configured `timeoutMs`. */
  | 'WORKTREE_TIMEOUT'
  /** The caller cancelled the operation. */
  | 'WORKTREE_ABORTED'
  /** A path cannot be cloned; the service copies it instead. */
  | 'WORKTREE_CLONE_UNAVAILABLE'
  /** A copied or linked path already exists in the worktree; the service keeps it. */
  | 'WORKTREE_PATH_ALREADY_EXISTS'
  /** Copying a path would exceed `copyBudget`; the service skips it. */
  | 'WORKTREE_COPY_BUDGET_EXCEEDED'
  /** The plugin configuration holds a value the service cannot act on. */
  | 'WORKTREE_INVALID_CONFIG'

/** Typed worktree service failure; `code` is one {@link WorktreeServiceErrorCode}. */
export class WorktreeServiceError extends HarnessError {
  override readonly code: WorktreeServiceErrorCode

  /**
   * @param message - what failed.
   * @param code - failure class.
   * @param options - standard `cause` chaining.
   */
  constructor(message: string, code: WorktreeServiceErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'WorktreeServiceError'
    this.code = code
  }
}

/** git is not installed, or only the macOS developer-tools stub is. */
export class GitUnavailableError extends WorktreeServiceError {
  constructor() {
    super('git is not available on this host', 'WORKTREE_GIT_UNAVAILABLE')
    this.name = 'GitUnavailableError'
  }
}

/** The path is not inside a repository with a working tree. */
export class NotARepositoryError extends WorktreeServiceError {
  /**
   * @param path - the path that was given.
   * @param detail - git's explanation, or why the checkout cannot host worktrees.
   */
  constructor(readonly path: string, detail: string) {
    super(`"${path}" is not a repository that can host worktrees: ${detail}`, 'WORKTREE_NOT_A_REPOSITORY')
    this.name = 'NotARepositoryError'
  }
}

/** The path is not a linked worktree of its repository, so removing it would delete a primary checkout or an unrelated directory. */
export class NotALinkedWorktreeError extends WorktreeServiceError {
  /**
   * @param path - the path that was given.
   */
  constructor(readonly path: string) {
    super(`"${path}" is not a linked worktree`, 'WORKTREE_NOT_LINKED')
    this.name = 'NotALinkedWorktreeError'
  }
}

/** The worktree holds uncommitted or untracked work and removal was not forced. */
export class WorktreeDirtyError extends WorktreeServiceError {
  /**
   * @param path - the worktree.
   * @param entries - `git status --porcelain` entries, excluding the shared links this plugin created.
   */
  constructor(readonly path: string, readonly entries: readonly string[]) {
    super(`Worktree "${path}" has uncommitted or untracked changes`, 'WORKTREE_DIRTY')
    this.name = 'WorktreeDirtyError'
  }
}

/** The worktree is locked, so git would refuse its removal. */
export class WorktreeLockedError extends WorktreeServiceError {
  /**
   * @param path - the worktree.
   * @param reason - the recorded lock reason, empty when none was given.
   */
  constructor(readonly path: string, readonly reason: string) {
    super(`Worktree "${path}" is locked${reason ? `: ${reason}` : ''}`, 'WORKTREE_LOCKED')
    this.name = 'WorktreeLockedError'
  }
}
