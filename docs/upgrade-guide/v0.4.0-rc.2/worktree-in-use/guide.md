---
kind: upgrade-guide
description: "A worktree folder that another Workspace uses is no longer removed, and long writes are reported through connection/unfinished-write."
---

# Worktree folders in use stay, and long writes are reported

## Change

- `workspace.removeWorktree` fails with `workspace/worktree-in-use` while another Workspace has a folder in the worktree, with or without `force`. Its details name those Workspaces in `usedBy`, which `workspace.inspectWorktree` also returns. The delete dialog names them and removes only the Workspace.
- Archiving a Session keeps the worktree it created while a Workspace has a folder in it.
- The synchronous `connection/unfinished-write` waterfall reports operations that are still writing data and are neither Session turns nor jobs. File uploads, DeepSeek chat imports, plugin changes, and worktree creation and removal answer it. Desktop asks before an update or a quit interrupts one.

Affected: clients of the Workspace API that remove worktrees, and plugins that write data for a long time.

## Migration

1. Handle `workspace/worktree-in-use`: remove the folder from the Workspaces in `usedBy`, or delete only the Workspace with `workspace.delete`.
2. In a plugin with a long write, answer `true` to `connection/unfinished-write` while it runs, and return `next()` otherwise.
