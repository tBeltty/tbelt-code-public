/** Workspace removal and new-worktree dialogs, keyed by their captured request. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { WorkspaceId, WorkspaceView } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { WorkspaceActionRequest, WorkspaceBrowserProps, WorktreeInspection } from '../contract/slots.ts'
import css from './WorkspaceBrowser.module.css'

type DeleteProps = Pick<
  WorkspaceBrowserProps, 'deleteWorkspace' | 'inspectWorktree' | 'removeWorktree' | 'settleWorkspaceAction' | 't'
> & {
  request: WorkspaceActionRequest
  workspaces: readonly WorkspaceView[]
}

type WorktreeProps = Pick<
  WorkspaceBrowserProps, 'createWorktreeWorkspace' | 'startSession' | 'settleWorkspaceAction' | 't'
> & { request: WorkspaceActionRequest }

/** @param props - captured request, current Workspace list, and existing mutations. @returns the active dialog. */
export function WorkspaceDialogs(props: DeleteProps & WorktreeProps) {
  return props.request.action === 'delete' ? <DeleteWorkspaceDialog {...props} /> : <NewWorktreeDialog {...props} />
}

/** Confirm a Workspace deletion; a linked git worktree also loses its checkout unless another Workspace uses it. */
function DeleteWorkspaceDialog({
  request, workspaces, deleteWorkspace, inspectWorktree, removeWorktree, settleWorkspaceAction, t,
}: DeleteProps) {
  const [deleting, setDeleting] = useState(false)
  const [deleteCommittedId, setDeleteCommittedId] = useState<WorkspaceId | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // What removing the target would do to its directory; `null` until the Host answers, or when it cannot say.
  const [deleteWorktree, setDeleteWorktree] = useState<WorktreeInspection | null>(null)
  const inspectWorktreeRef = useRef(inspectWorktree)
  inspectWorktreeRef.current = inspectWorktree
  useEffect(() => {
    let current = true
    inspectWorktreeRef.current(request.workspaceId).then((inspection) => {
      if (current) setDeleteWorktree(inspection)
    }).catch((reason: unknown) => {
      // An unreadable worktree state leaves the plain registration delete; the Host refuses a dirty removal itself.
      console.warn('worktree inspection rejected:', reason)
    })
    return () => { current = false }
  }, [request.workspaceId])
  useEffect(() => {
    if (deleteCommittedId === null
      || workspaces.some(workspace => workspace.workspaceId === deleteCommittedId)) return
    setDeleting(false)
    setDeleteCommittedId(null)
    settleWorkspaceAction()
  }, [deleteCommittedId, workspaces, settleWorkspaceAction])
  const closeDelete = useCallback((): void => {
    if (deleting) return
    settleWorkspaceAction()
    setDeleteError(null)
  }, [deleting, settleWorkspaceAction])
  const usedBy = deleteWorktree?.usedBy ?? []
  const worktree = deleteWorktree?.linked === true && usedBy.length === 0 ? deleteWorktree : null
  const confirmDelete = useCallback((): void => {
    /* v8 ignore next -- the button is disabled while deleting. */
    if (deleting) return
    setDeleting(true)
    setDeleteCommittedId(null)
    setDeleteError(null)
    const removal = worktree === null
      ? deleteWorkspace(request.workspaceId)
      : removeWorktree(request.workspaceId, { force: worktree.uncommitted.length > 0 })
    removal.then(() => {
      // Keep the confirmation pending until this component has rendered the
      // committed list projection without the deleted id. Closing earlier
      // exposes one stale React frame to the next Create Workspace gesture.
      setDeleteCommittedId(request.workspaceId)
    }).catch((reason: unknown) => {
      setDeleting(false)
      setDeleteError(reason instanceof Error ? reason.message : String(reason))
    })
  }, [request.workspaceId, deleteWorkspace, worktree, deleting, removeWorktree])

  const uncommitted = worktree?.uncommitted ?? []
  const removeLabel = uncommitted.length > 0 ? 'delete.worktree.discard' : 'delete.worktree'
  const confirmLabel = t(worktree === null ? 'delete' : removeLabel)
  return (
    <Modal
      open
      onClose={closeDelete}
      closeLabel={t('close')}
      tone="warning"
      title={t(worktree === null ? 'delete.workspace' : 'delete.worktree')}
      description={worktree === null
        ? t('delete.desc', { name: request.displayTitle })
        : t('delete.worktree.desc', { name: request.displayTitle, branch: worktree.branch ?? '' })}
      footer={(
        <>
          <Button variant="outline" disabled={deleting} onClick={closeDelete}>{t('cancel')}</Button>
          <Button
            variant="outline"
            className={css.deleteAction}
            disabled={deleting}
            onClick={confirmDelete}
          >
            {confirmLabel}
          </Button>
        </>
      )}
    >
      {usedBy.length > 0 && (
        <>
          <div className={css.deleteStatus}>{t('delete.worktree.used')}</div>
          <ul className={css.archiveActivity}>
            {usedBy.map(id => <li key={id}>{workspaces.find(workspace => workspace.workspaceId === id)?.title ?? id}</li>)}
          </ul>
        </>
      )}
      {uncommitted.length > 0 && (
        <>
          <div className={css.deleteStatus}>{t('delete.worktree.dirty')}</div>
          <ul className={css.archiveActivity}>
            {uncommitted.map(entry => <li key={entry}>{entry}</li>)}
          </ul>
        </>
      )}
      {deleting && <div className={css.deleteStatus} role="status">{t(worktree === null ? 'delete.pending' : 'delete.worktree.pending')}</div>}
      {deleteError !== null && <div className={css.renameError} role="alert">{deleteError}</div>}
    </Modal>
  )
}

/**
 * Create a worktree as the dialog mounts and start a Session in it. Setup commands on the Host may take a while,
 * so the Session starts once the Workspace exists.
 */
function NewWorktreeDialog({ request, createWorktreeWorkspace, startSession, settleWorkspaceAction, t }: WorktreeProps) {
  const [error, setError] = useState<string | null>(null)
  const busy = error === null
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    createWorktreeWorkspace(request.workspaceId).then((created) => {
      settleWorkspaceAction()
      startSession(created.workspaceId)
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : String(reason))
    })
  }, [request.workspaceId, createWorktreeWorkspace, startSession, settleWorkspaceAction])
  const close = useCallback((): void => {
    if (!busy) settleWorkspaceAction()
  }, [settleWorkspaceAction, busy])
  return (
    <Modal
      open
      onClose={close}
      closeLabel={t('close')}
      title={t(busy ? 'menu.newWorktreeSession' : 'worktree.failed.title')}
      footer={<Button variant="outline" disabled={busy} onClick={settleWorkspaceAction}>{t('close')}</Button>}
    >
      {busy && <div className={css.deleteStatus} role="status">{t('worktree.creating')}</div>}
      {error !== null && <div className={css.renameError} role="alert">{error}</div>}
    </Modal>
  )
}
