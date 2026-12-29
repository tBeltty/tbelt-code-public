---
kind: upgrade-guide
description: "The window frame holds the sidebar, search and panel buttons in a strip above every column; closed sidebars take no width, and some slots move or lose their occupant."
---

# The window frame has a control strip

## Change

A 44px strip spans the top of the window on every platform. The conversation and the right panel are boxes below it.

| Slot or value | Before | Now |
|---|---|---|
| `shell.leading` | Mounted only on macOS beside a closed sidebar, without owner props | Always mounted, with the owner prop `collapsed` |
| `shell.trailing` | Did not exist | A single root-scoped slot at the strip's end; `ui-sidebar-right` fills it |
| `sidebar.toggle.badge` | Declared by the `sidebar` entry | Declared by the `shell.leading` entry of `ui-sidebar` |
| `conversation.session.header.corner` | Held the right panel's expand button | Has no shipped occupant |
| `sidebar.brand.mark`, `sidebar.brand.name` | Fell back to the product mark and version | Have no fallback; an empty row takes no room |
| `sidebar` owner prop `width` while closed | 56 on Web and Linux | 0 on every platform, and the closed column is `inert` |
| `--dsh-frame-leading-clearance`, `--dsh-frame-top-clearance` inside the main and right columns | The window controls' insets | 0, because the strip holds those controls |

`ctx.uiWorkspace` gains `requestSearch()`, which opens the sidebar's search field.

## Migration

1. In a replacement of `shell.leading`, read `collapsed` and render controls for both states.
2. Declare `sidebar.toggle.badge` in your own `shell.leading` entry if you replace that slot and keep the update mark.
3. Move a control that opened from the collapsed 56px sidebar into the strip or a sidebar footer action.
4. In a composition with its own `UiWorkspace` provider, implement `requestSearch()`.
