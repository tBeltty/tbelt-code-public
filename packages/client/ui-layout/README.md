---
description: "Shell layout for the Web GUI: the control strip and the three-column AppFrame below it, whose right column is a track for an edge-anchored panel, the panel-geometry service, and theme presentation; for users and maintainers of the window chrome."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-layout

## Summary

This package provides the Web GUI's window frame: a control strip along the top edge, the conversation and right panel as boxes on one opaque ground, edge-column widths, and `ctx.layout` presentation control. The right column concedes space before the center; its occupant renders fullscreen while the frame retains the wide-screen track underneath. The theme presenter owns color scheme, alias tokens, font sizes, font lists, and document metadata. Dragged sidebar and right panel widths survive a reload; the rest of the frame state resets.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Desktop Mod+B toggles the left sidebar through the same layout action used by its controls. The shortcut remains available inside the navigation drawer, is unavailable behind other modal dialogs, and yields to terminal input.

The root slot composes the sidebar, main content, and right column. While no plugin occupies the `sidebar` slot, the frame reserves no sidebar column, drawer, or resize handle, and the centre takes that width. The sidebar spans 264–420px, defaults to 280px, and takes no width while closed; its column stays mounted and `inert`. Below 768px, without a native Windows caption, it uses a modal drawer without reserving a column; the control strip retains the reopen controls, and navigation closes the drawer. Below 1024px it collapses automatically, and opening the right panel collapses a manually expanded sidebar. The right panel first opens at 45% of the viewport, then retains the user's pixel preference, capped at 70%. The browser saves the sidebar width and the dragged right panel width for the page's origin and restores them on reload; closing the sidebar discards its width, so it reopens at 280px. To protect 400px for the center, the frame first reduces the right panel to 300px, then reports insufficient room so its occupant closes it, and only then compresses the center further. Dragging has no transition delay; the right handle is absent while closed or fullscreen.

When the browser reports a folded device in landscape and the frame is at least 768px wide, the expanded sidebar occupies half the frame. This midpoint heuristic targets book postures with a vertical center fold; it does not identify the hinge direction or reserve its physical width, so horizontal or off-center folds are not supported by this adjustment. Its resize handle is hidden; unfolding restores the saved width. Fold changes at a stable viewport width use the existing track transition; reduced motion disables it. Browsers without the device-posture media feature keep the ordinary layout.

The drawer mask fades with the panel’s transition duration and easing on both open and close; reduced motion disables both transitions. Entering drawer mode from an already collapsed sidebar hides the drawer immediately; an expanded sidebar keeps its closing slide. The drawer has a 0.5px edge line, and its frame does not scroll. While open, the drawer has no transform, so `position: fixed` content in the `sidebar` slot, such as a footer action's popover, is positioned against the viewport and can extend past the drawer edge; while the drawer slides, that content moves with it and is clipped at its edge. On macOS the frame paints an opaque ground behind every column, so window vibrancy does not show through; the ordinary sidebar still fades its own fill on native fullscreen changes without fading its content, and reduced motion disables this background transition. The frame fills the shell’s layout viewport, retaining its height while the keyboard opens. Drawer backing and mask cover the shell’s full height, including `shell.bottom`, above fullscreen and floating right panels. Browser-owned status and address bars remain outside the shell; the layout adds no synthetic safe-area insets.

Global panels occupy the root-scoped `main` keyed slot; `conversation` is the reserved key for the Conversation. `ctx.layout.selectPanel(id)` selects a registered panel, and `null` selects the Conversation without changing the current Session. The Plugins page contributes one of the shipped global panels.

The single root-scoped `shell.bottom` slot spans the full width below the three columns. Its occupant controls its own height and visibility; the columns shrink by that height, and empty content reserves no space. Main-panel navigation preserves the bottom component. Column resize handles stop above it, while `shell.overlay` covers the whole frame. The default composition leaves this slot empty.

<a id="control-strip"></a>
### Control strip and boxes

A 44px strip spans the window's top edge in every host, above the columns and before them in Tab order. Its two root-scoped single slots stay mounted over every main panel and in both sidebar states: `shell.leading` at the start receives `collapsed`, whether the sidebar is closed, and ui-sidebar fills it; `shell.trailing` at the end has no owner props, and ui-sidebar-right fills it. The strip is `inert` while the drawer covers it. It marks itself `data-window-drag`: ui-web base.css turns that mark into the one darwin drag rule, so the strip's blank runs drag the window while its controls stay clickable. Outside fullscreen on macOS its content starts at 88px, after the traffic lights. The frame's own drag rule is the Windows caption row, which belongs to that platform.

Below the strip, the conversation or global panel is a box with the medium corner radius, a 0.5px line and a 9px gap to the window's edges (3px to an open sidebar). The frame publishes `--dsh-frame-gap`. Its right column alone receives `--dsh-frame-sidebar-width` and `--dsh-frame-main-start`, the box's left edge, which ui-sidebar-right reads to draw its own box and its fullscreen width, so dragging the sidebar does not restyle the conversation. Boxes set `--dsh-frame-leading-clearance` and `--dsh-frame-top-clearance` to zero for their content, because no window control reaches them; the root element keeps both for overlays portalled to the body.

On Windows Electron's `data-windows-titlebar` documents the strip is the caption: it takes the caption's height, and its end padding leaves the native caption buttons free through `--dsh-windows-caption-width`, which the desktop preload sets from `env(titlebar-area-*)` because CSS Modules rename environment variables in a component sheet. The frame also publishes `--dsh-windows-content-radius` there, and `--dsh-windows-sidebar-width` on the right column alone. While the sidebar is closed the frame sets `data-windows-sidebar-collapsed` on the document root, so the caption menu can position itself even if it mounts later. Ordinary Web documents do not receive the marker.

The root publishes `--dsh-frame-top-clearance` for the reserved strip (48px on macOS, the caption height on Windows), and `--dsh-frame-overlay-top` adds 20px for dialogs and menus. Native fullscreen reduces the overlay inset to 20px; dialogs retain their own 24px minimum. `--dsh-frame-chrome-top` excludes the Windows caption from modal mask painting and becomes zero in fullscreen. The full-viewport modal layer still blocks background clicks. Plain browser documents publish none of these values.

### Theme presentation

The presenter consumes resolved theme snapshots and projects them onto the document: `html { color-scheme }` for native UA chrome, `body[data-ds-dark-theme]` from the active color scheme, the theme's alias tokens, `--dsh-content-font-size`, `--dsh-code-font-size`, `--dsh-terminal-font-size`, and each non-empty `--dsh-font-family-<role>` list as inline variables on body, and one owned `<meta name="theme-color">` whose content follows the computed body background. It also refreshes that metadata when document-head style elements are installed, edited or removed. Disposing the presenter stops this observation and removes its metadata node with its other global writes.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The root registration supplies folded-landscape posture through an injected observable. The renderer owns its media-query subscription; AppFrame reads the snapshot through the bound hook. Client registrations running without browser media APIs use the ordinary layout.

`selectPanel(id)` checks the live `main` registry before changing selection; an absent key throws and leaves the current panel intact. `beginNavigation()` returns an abort signal for an asynchronous UI navigation. A later call, a valid panel selection (including repeated selection), or layout disposal aborts that signal without cancelling underlying Session creation. Consumers check the signal before committing navigation or moving drafts.

One registration declares the frame slots and binds `ctx.layout` methods `selectPanel`, `toggleSidebar`, `openRightbar(track, fullscreen, instant?)`, and `closeRightbar(instant?)`. One root store separates `panelInfo` selection from `layoutInfo` measurements, width preferences, and presentation reports. The registration restores the width preferences from the `dsh.layout.widths` localStorage entry: a missing or invalid member keeps its default, the sidebar is clamped into its drag range, and the right panel keeps its 300px floor while the frame applies the 70% ceiling at render time. It saves both widths whenever either changes, including on each drag frame, except the right panel's first-open default. A handle press that never moves changes no width. `ctx.layout.panelInfo` and the standard `usePanelInfo` hook share the same selection source; AppFrame subscribes to the stable layout object. The `rightbar` owner supplies actual `width`, `viewportWidth`, and normal-presentation eligibility `canShow`; insufficient room causes a deterministic close, never automatic reopening on widening. Fullscreen hides the width handle without releasing a track the occupant retains. AppFrame keeps the column containers mounted. The right column's root controller renders `rightbar.session` through `SessionProvider` only while the Conversation is selected; the occupant reports no panel once no Session is on screen, which releases the track. The independent title component uses the selected Session title only while the Conversation is visible, with the build-configured product title or localized `common.brand.localBuild` as its fallback; locale revisions update that fallback. The theme presenter is a second effect: pure DOM writes from resolved snapshots — initial state through the getter once, then event-driven only, with no React path. It applies palette, font-size, font-list, and token variables before measuring the rendered background as the single color authority. Fullscreen presentation suppresses grid and handle transitions; its occupant reports the new columns only after covering the frame. Fullscreen exit keeps transitions suppressed while the frame installs its destination geometry: close removes the right track, and restore retains it. A report that its occupant marks `instant` is installed the same way. Subsequent normal geometry actions restore ordinary transitions.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these pages when the layout surface is not enough. They move from the frame to the columns it renders and the theme it presents.

- [ui-sidebar](../ui-sidebar/README.md) — occupies the `sidebar` column and its seats.
- [ui-conversation](../ui-conversation/README.md) — occupies the `main` key `conversation`.
- [ui-sidebar-right](../ui-sidebar-right/README.md) — occupies the `rightbar` column with one docking surface per session.
- [ui-theme](../ui-theme/README.md) — the theme seam whose resolved snapshots the presenter consumes.
- [Web client architecture](../../../docs/subsystems/web-client.md) — how browser plugin rows load and register slots.

-----

<a id="model-experience"></a>
## Model Experience

None, as the layout shell manages browser viewing state; nothing here reaches a model request.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define the current layout behavior. They are current package constraints, not a general window-manager comparison or a task backlog.

- **Saved widths belong to the browser origin** — each width is one frame-wide preference shared by every Session and tab of the origin, not a per-Session fact; the tab that changes a width last overwrites both saved widths. Reload does not restore a collapsed sidebar.
- **Extremely narrow windows** — after the right panel closes, the center may still fall below 400px; browser drawers reserve no sidebar width below 768px.
- **Track and panel travel on one shared curve only while animating** — during a discrete open/close the frame sets `data-animating`, outside a drag passes the same state to the sidebar as its `animating` owner prop, and its track transition and the occupant's slide read the same duration and easing variables; an occupant that used its own would detach the panel's edge from the conversation's while squeezing. Drags and instant presentation switches run transition-free, so the curve does not cover them.
- **Suppressed transitions last until the next geometry action** — after a fullscreen exit or an instant report, a fold change or a change of `sidebar` slot occupancy that arrives before any geometry action lands without easing.
- **`AppFrame.module.css` keeps rules the box sheet replaces** — it stays as upstream wrote it, so upstream changes still apply cleanly; `FrameBoxes.module.css` is imported after it and holds the values in use.
- **No scroll anchoring during squeeze reflow** — layout changes may move the reader's viewport.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
