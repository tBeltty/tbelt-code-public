---
description: "The workspace group map: the persistent workspace entity family, durable workspace and environment records, and session membership by id, for users and maintainers navigating the group."
kind: "package-group"
---

# packages/workspace

## Summary

The workspace family lets a host product keep an ordered list of named projects, each with the sessions it accounts and the directories they work in. Users can browse those projects and sessions, hide a session from the grouping without deleting it, and remove a project without deleting its folder or session history. Hidden or removed sessions remain available as ungrouped history. Choose this family for a persistent project surface; it requires session storage and a persistence backend, and it does not expose tools, prompts, or session events to the model.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

| Package | Role | ctx key |
|---|---|---|
| [`workspace`](workspace/README.md) | Provides named, ordered projects, the sessions each accounts, and the saved environment that lists each project's directories | `ctx.workspaceRegistry` |
| [`worktree`](worktree/README.md) | Creates, lists, and removes git worktrees for sessions and lets confined sessions commit inside them | `ctx.worktrees` |

-----

<a id="related-documentation"></a>
## Related documentation

- [Workspace subsystem](../../docs/subsystems/workspace.md) — the authoritative feature contract for projects and their sessions.
- domain KV storage Decision Record — the storage design behind project records.
- Workspace UI product-flow Decision Record — how the first start builds projects from session history and how the GUI orders them.
- historical Workspace registration deletion decision — why removing a project never deletes its folder or sessions.

-----

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
