---
description: "Settings shell, ownerless copy, and durable product-onboarding namespace for the dsh web client: the General section, trigger chrome, and onboarding ledger projection."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-general

## Summary

Use this package to give the dsh web client a Settings panel, connection-recovery control, feature-contributed navigation, and sequential first-run onboarding. Users can open it from the sidebar, retry a failed connection immediately, and access a local configuration file when the Host makes one available on a loopback browser. Feature packages supply their own settings rows, sections, and onboarding steps; this package supplies their shared presentation and the Coding Tools switch without adding onboarding copy.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

The Settings panel is 1120 × 840, bounded by the viewport, with a 245px navigation column on the shell grey (216px while the viewport is at most 1168px wide) and the page beside it. The search field and the action row stay in place while the page list and the page scroll on their own. The panel portals beside `#root` rather than inside it, so a macOS window drag region a chrome row declares later in document order cannot swallow its controls.

Below 768px viewport width, in browsers and Desktop windows alike, the panel is one box that fills the viewport below the window controls, with the frame's 9px margins, and shows one view at a time: the page list first, then the chosen page under a **Settings** button that returns to the list. Opening Settings on a requested section shows that page directly. Section content keeps a 20px inline padding at that width.

<a id="use-this-package"></a>
## Use this package

Users reach the shell through the sidebar's bottom Settings control; feature plugins contribute their pages and onboarding steps through the slot ledgers this shell projects. In both the expanded sidebar and collapsed rail, the control exposes the localized Settings label as its accessible name. A pale-yellow **Disconnected** action beside Settings indicates browser offline suspension; its permanent retry glyph marks the retry action, which the Spanish outage copy also names. Every recovery attempt shows the shared ongoing loader beside **Reconnecting** with one to three dots advancing every 500ms, and an attempt stays visible for at least 800ms so brief retries do not flicker. Selecting either yellow state starts an immediate retry; press feedback stays within the warning palette. Recovery changes the region to pale-green **Connected** for two seconds from the moment the green pill becomes visible. The pill fades in on appearance, fades out over 150ms on removal, and sizes to its current label. Initial startup and uninterrupted healthy operation remain silent. The shell registers the `settings.section.view` Component Factory, which declares `settings.section`, and renders the modal panel, the navigation built from `settings.section` entries, the selected page through that Factory with a `close` that closes the panel, and exactly one mounted onboarding step at a time.

In a browser below 768px, the body-portaled panel takes its size from the CSS layout viewport without additional safe-area padding, and the mask behind it has the sidebar's color. It keeps a fixed layout height rather than measuring the software keyboard; focused controls rely on the browser’s native viewport panning.

Windows, Linux and macOS desktop windows at every width, and wider browser windows, use the [frame’s shared overlay inset](../ui-layout/README.md#control-strip) and keep at least 24px of viewport margin. The mask leaves the Windows and Linux captions unpainted; the full-viewport layer still blocks background clicks.

When the page reconnects to a Host running another release, a **Service version changed** dialog draws two lines: **Service** from the Host's previous release (gray) to its current release, joined by a thin solid green arrow because the Host already switched, and **Page** from the release this page booted from to the Host's release (gray), joined by an equally thin dashed gray arrow because only a reload completes it. A line shows versions when its two versions differ and commits otherwise. The page applies no plugin update from that release. **Reload to load the new version** loads it; **Not now**, the close control, a mask click, and Escape keep the page at its own release and stop asking about that Host release. When the Host returns to the page's release, the dialog closes and live updates resume.

When the page list exceeds the panel's available height, it scrolls independently of the page and keeps the search field and the action row fixed.

In Desktop, the account-row update control shows availability, progress, verification, readiness, and persistent retry feedback. It shares the connection indicator’s 28px height, 8px corners, 14px icon slot, 4px icon gap, and 12px medium text with an 18px line height; update-state border, fill, and text colors remain independently defined. Retry text and its dot use the same brand blue as other update labels; numeric download progress has no ellipsis and uses tabular digits with space for three digits and the percent sign to keep its width stable. The preload carries semantic phase, version, progress, and classified failures; the component resolves every visible and accessible string from the active `settings` locale, including after an in-application language change. Selecting the download percentage opens the shell’s download-status dialog; closing it leaves the download running. Selecting an available update starts downloading; installation requires a separate shell-owned confirmation. A collapsed sidebar shows the same status as a brand-blue dot on its top expand button, including failures. Connection feedback takes priority except during shell-reported installation, when the expected backend disconnect must not hide update status. Failure restores connection feedback. Both controls share one carrier subscription; browser code cannot choose packages or authorize installation. [Desktop updates](../../../apps/desktop/README.md) owns the release workflow. Checking, verifying, and preparing-to-restart tooltips show only the supplied version; without a version, they retain the state label. Desktop update tooltips preserve the complete version and prerelease suffix without adding v or V; their error summaries match the shell update dialogs, including guidance to exit fullscreen and retry after a fullscreen-transition timeout.

Settings visibility and section selection live in the shell owner store. The shell supplies the effective Settings binding to the contributed launcher for menu keycaps and `aria-keyshortcuts`; the fallback button uses the same binding for hover and keyboard-focus hints and `aria-keyshortcuts`. The Settings command (Desktop: `Mod+,`; Windows/macOS Web: `Mod+Alt+,`) toggles the dialog when Settings is in front or no modal is open; the sidebar control opens the same dialog. The command cannot open or close Settings while the shortcut reference or another modal is in front. Held-key repeats do nothing. The account menu opens General settings; closing the dialog clears the section selection. Opened without a requested section, the dialog shows the first section and keeps showing it while it stays open, also when another section registers ahead of it, as the account section does once a sign-in completes. Onboarding can open a specified section. Initial focus lands on the selected section in the navigation, or on the title when no sections are available, without drawing a focus outline. The section buttons precede header actions and Close in the Tab order. Tab and directional navigation retain their visible focus indicators. `Mod+/` can open the shortcut reference above Settings; `Escape` closes the top dialog and restores focus to its invoking control. Return focus omits outlines after shortcut, Escape, or pointer dismissal.

While the shell is registered, it provides `ctx.settingsNavigation`, typed in [ui-settings](../ui-settings/README.md#opening-settings-from-other-features). Its `openSection(id)` opens the dialog on that section through the shell owner store; an id no `settings.section` entry registers opens the first section. The service is withdrawn with the shell registration.

### Pages, groups and search

The navigation shows pages in four titled groups, and a group without pages is hidden:

| Group | Pages, in order |
|---|---|
| Preferences | Account, General, Appearance, Conversation, Keyboard shortcuts, Notifications |
| Agent | Models, Web search, Agent presets, Spending, Permissions, Browser |
| Connections | Remote connection |
| Other | Every other `settings.section` entry, by `order` |

A `settings.section` entry whose `id` the first three groups name takes that place; its `order` decides only among entries in **Other**. General, Appearance, Conversation, Keyboard shortcuts and Notifications are five views of the one `general` section. A view without rows is hidden, and `openSection('general.appearance')` opens one directly.

The search field finds pages by title and description, General rows by their `label`, and the options of shipped pages by the names and descriptions in their own dictionaries. Opening a result shows the page, scrolls to the option, and focuses its control; an option inside a folded region unfolds it first. `Enter` opens the first result, `ArrowDown` moves into the results, and `Escape` clears the field before it closes the panel.

<a id="the-general-section"></a>
### The General section

The current release version appears at the bottom of General Settings in Web and Desktop, using the build’s `DSH_CLIENT_VERSION` metadata and the active language; partial builds without version metadata omit the row. In Desktop, while Nightly is locked, clicking **Current version** five times opens a warning confirmation dialog (with initial focus on **Cancel**) that unlocks the **Nightly** option and switches immediately to `nightly`.

The Coding Tools switch controls the shared `ui-settings.enabled` preference described by [ui-settings](../ui-settings/README.md#use-this-package). It is available in both Web and desktop, follows accepted changes immediately, and disables duplicate input while a write settles. A failed write displays localized retry guidance. On Desktop, a change made with this switch reports `code_work_view_toggle` with the new value through the optional [product analytics](../product-analytics/README.md) service, timestamped at the click. Only a write that changes a known value and leaves the preference at the requested value reports; requesting the current value, an unknown previous value, a failed write, and preference updates made elsewhere report nothing.

The General pages render the `settings.general.group` list with shared headings, theme-aware cards, and spacing. Group registrations supply a unique `id`, localized `label` (a string or locale-following function), and ascending `order`. Empty group outlets and empty child item outlets hide their cards without preventing later contributions; conditional rows leave no empty separators. Each feature owns its row copy, controls, and settings writes.

For a group component that directly renders its child item outlet, the page draws one divider between two adjacent item registrations and removes the bottom border of each registration’s final DOM root. A `null` registration adds no divider. Plugins own the layout and separators inside a registration, including multiple Fragment roots; use element roots for automatic dividers, not plain text or portal-only output.

Register into an existing group’s item slot to choose its location. A row whose `id` no page names appears in the last column's page and card:

| Group ID | Order | Item slot | Page and card of a new row |
|---|---|---|---|
| `general` | 10 | `settings.general.item` | General, Preferences |
| `display` | 20 | `settings.general.group.display.item` | Conversation, Chat experience |
| `interaction` | 30 | `settings.general.group.interaction.item` | General, Message box |
| `notifications` | 40 | `settings.general.group.notifications.item` | Notifications |
| `data` | 50 | `settings.general.group.data.item` | General, Data management |
| `updates` | 60 | `settings.general.group.updates.item` | General, Updates |

A custom group appears at the end of the General page under its own label. Give a row a localized `label` to make it searchable by name.

The shipped rows are placed as follows. General holds Language, the message-box options (busy-session sending and link opening), Show coding view, Keep the computer awake, Session log preferences, and Current version. Appearance holds the theme and the fonts. Conversation holds Default session permission, the three work-details preferences (Work details, When to collapse work details, and Replies after collapse), Personalized recommendations, performance and usage, and the new-file preview. Keyboard shortcuts and Notifications hold their own rows. Item `id` and `order` apply within the chosen slot; no `groupId` option is needed.

A custom group declaration-merges its exact item key into `SlotMap`, registers its own component, and declares that item slot at runtime in `children`. The component renders the child outlet through `PropsRenderSlots`; the page supplies the surrounding header and card. Given `ctx` in your plugin’s `apply`, a namespace-bound `t`, and your module-level `AcmeRow` component, register:

```tsx ignore-check
import type { PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SettingsGeneralItemOwnerProps } from '@deepseek-ai/dsh-client-ui-settings/client'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    'settings.general.group.acme.item': {
      kind: 'list'; scope: 'root'; owner: SettingsGeneralItemOwnerProps
    }
  }
}

type AcmeItemSlot = 'settings.general.group.acme.item'

function AcmeGroup({ renderSlot }:
  PropsRuntime<'settings.general.group'> & PropsRenderSlots<AcmeItemSlot>) {
  return renderSlot('settings.general.group.acme.item', {})
}

ctx.slots.inject('settings.general.group', () => ctx.slots.register({
  name: 'settings.general.group', id: 'acme', order: 45,
  label: () => t('settings.groupTitle'),
  children: { 'settings.general.group.acme.item': { kind: 'list', scope: 'root' } },
}, AcmeGroup))

ctx.slots.inject('settings.general.group.acme.item', () => ctx.slots.register({
  name: 'settings.general.group.acme.item', id: 'acme-preference', order: 0,
}, AcmeRow))
```

`ctx.slots.inject` waits for each declaration, removes its contributions when that declaration collapses, and restores them after redeclaration. Unloading a group removes its child declaration and rows together; unloading a contributing plugin removes its own registrations.

### Opening the configuration file

On a loopback browser, the shell renders **Open configuration file** only when the Host confirms that a provider-owned local document can be prepared. The action opens that document in the native text editor (bypassing the browser file association on macOS). Remote browsers never register this native-open action, including on configured public deployments; their preferences persist through the Host settings service.

### Onboarding steps

The onboarding ledger projects in ascending order and mounts exactly one step at a time. Registrants own durable completion, capability readiness, copy, mutations, and their visible wrapper, so independently registered flows cannot stack and the shell does not become a second configuration fact source. Visible steps own their dialog chrome and app-root `inert` lifecycle.

Access: the settings shell, `settingsNavigation`, and the `settings.open` shortcut are registered only while the current Peer may call `settings/describe`. The owner always has access.

-----


<a id="understand-the-implementation"></a>
## Understand the implementation

The shell declares settings.launcher for an account-owned sidebar menu and retains the Settings button as its fallback. The launcher receives settingsOpen, whose false-to-true edge marks one Settings entry, so a registrant acts once per entry instead of on every re-render inside one open. Closing the dialog returns focus to the active launcher. In the expanded sidebar, the fallback uses the navigation rows' compact icon-label alignment and inset hover fill. Contributed launchers own their insets; the shell keeps its row full-width and its status indicator's trailing edge independent of account state. The collapsed rail retains its centered 36 × 36 px control. The launcher can pass a section ID to openSettings to open that section directly; an absent ID uses the default section. The shell also declares settings.notice and renders it in a zero-height, full-width row above the launcher row; its content floats over the sidebar list, so status indicators beside the launcher do not narrow its content; the collapsed rail hides that row without unmounting it.

<details>
<summary>Implementation internals — click to expand</summary>

The shell owns the chrome and the projections; it contributes the Coding Tools and Current version rows, while feature registrants own their additional content and copy. The panel's four seats — title, header, navigation, section — are its direct children and take their places from its grid, so one markup tree serves the wide window and the narrow one. `settings-window-styles.ts` merges the window's own classes over the base sheet.

### Ledger projections

The navigation is a projection of the `settings.section` ledger; nav labels may be locale-following thunks, resolved through `resolveSlotLabel` and re-rendered on the section ledger bump or the locale revision (an optional `ctx.get('locale')` read; no hard locale dependency). Each row renders its matching `settings.section.icon` contribution; without one, known built-in sections use their own glyph and other ids use the settings gear. The onboarding ledger projects in ascending order; the active registrant receives its id, `complete()`, and an `openSection(id)` callback, and completing or skipping transfers ownership to the next entry.

`settings-pages.ts` maps section ids to navigation groups and General rows to pages and cards. `settings-item-ledger.ts` projects the registered groups with their row ids and labels, so a page knows which cards have rows before it renders them.

The General pages project the winning `settings.general.group` entries in registration `order`, resolving their labels on group-ledger or locale changes. Group components own their child outlets; the page places rows by registered id and imports no feature controls.

### Connection recovery

The shell is an explicit recovery consumer, so it injects Connection directly rather than adding lifecycle controls to `ctx.remote`. Its private hooks compartment binds `ctx.connection.state`, while the component receives only the selected state and an injected callback for `ctx.connection.reconnect()`. `ConnectionIndicator` owns the inline presentation and receives all visible and accessible copy from the `settings` locale namespace; the shell owns the 800ms minimum-visible hold for the connecting state and the two-second recovered-state timer, which starts when the recovered pill becomes visible after the hold.

### Host release changes

The `shell.overlay` entry `host-release-change` binds `ctx.modules.entries.releaseChange` in its hooks compartment and receives two callbacks: one calls `ctx.modules.entries.dismissRelease()`, the other reloads the page. Release identities are Host data and render verbatim; [Client Modules](../modules/README.md#host-release-changes) owns which release counts as current.

### Document availability

On a loopback page, the Client loads the provider's `hasDocument` capability through `settings/describe` and renders **Open configuration file** only when the Host confirms that a provider-owned local document can be prepared. The action calls the pathless, browser-authenticated `settings/openSettingsDocument` Remote; the Host resolves the provider path again, materializes an absent document, and hands it to a native text editor (`open -t` on macOS, bypassing a browser file association; the desktop file association on Linux and Windows; Windows association after `wslpath -w` translation on WSL). Open failures keep the action available and render a localized error. Reopening the dialog or reconnecting refreshes availability after a transient read failure or Host topology change. Non-loopback pages withhold this native action through the Client policy.

### Host half

The Host half declares `welcomeNoticeVersion` as a volatile field of the `ui-settings-general` entry Config. The welcome step contributed by ui-settings-models reads and writes its `welcomeNoticeVersion` through the existing public settings boundary; the shell itself remains policy-free.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

These pages cover the settings surface family and the composition model.

- [ui-settings](../ui-settings/README.md) — the domain base whose slot types and scope service this shell builds on.
- [ui-sidebar](../ui-sidebar/README.md) — the sidebar shell hosting the `sidebar.settings` seat.
- [ui-settings-models](../ui-settings-models/README.md) — the feature package contributing the DeepSeek onboarding step.
- [settings](../../settings/README.md) — the durable user-settings seam and its file provider.
- [Web Client Slots](../../../docs/subsystems/slots.md) — the composition model behind the ledgers.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package is a browser-side UI plugin layer that registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define what the shell itself provides versus what features must supply; they are current package constraints.

- **Mobile software keyboards require device validation** — browser regression tests cover layout and focus, but native Safari keyboard panning and installed-PWA behavior remain unverified.
- **Search reads shipped dictionaries** — a plugin's own page is found by its title, and a plugin's General row by its registered `label`; options inside a plugin's page are not indexed.
- **Additional General rows require their feature plugins** — the shell supplies Coding Tools and Current version; feature plugins supply the remaining preferences.
- **The Windows caption badge keeps a side-opening bubble** — `DesktopUpdateBadge` occupies `sidebar.toggle.badge` in the caption and requests `side="right"`, so the Desktop-owned menu text can cover its bubble while the sidebar is collapsed on Windows; the sidebar toggle and New Session bubbles open below the caption instead (#4688).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
