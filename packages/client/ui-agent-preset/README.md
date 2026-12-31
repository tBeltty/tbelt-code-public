---
description: "Choose Agent presets and the new-task default in Web, offer or hide Chat mode, read what each mode does and what it declares. Authoring is guided to Creator mode."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-agent-preset

## Summary

Choose Agent presets and the new-task default in Web, offer or hide Chat mode, read what each mode does and what it declares. Authoring is guided to Creator mode.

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

The section heading and introduction form one group above the rosters; built-in and custom rosters retain a larger separation than their internal card spacing.

Settings shows the built-in and custom card groups with default highlighting and card-body selection; a group without presets is omitted, except the custom group, which keeps its Creator entry on screen. Coarse-pointer devices show complete card descriptions; other devices clamp descriptions to four lines with the full text available on hover. Every card offers “View configuration”, which opens the preset's declared plugin list as read-only YAML in the Loader's own dialect (`!!js` conditions included); a failed preset stays readable because its diagnostic points into that YAML. Escape closes only the viewer and returns focus to its card; leaving Settings clears the viewer, and a late read does not reopen it. The page edits nothing: the Creator entry starts a Creator-mode task that authors or overrides a preset as a bundle, offered while the `cordis` preset is on the roster and a conversation flow exists.

With Coding Tools off in Settings, the new-session picker and Settings roster offer Standard, Creator, and custom presets; turning them on also offers PTC, Minimal, and Fast. Chat follows its own switch in both states. **Offer Chat mode**, below the built-in cards, shows or hides the shipped Chat preset in both pickers and on the roster. Until someone sets it, Chat stays hidden and the switch turns itself on once the profile uses Chat: a stored conversation recorded under Chat, a stored imported conversation that records no preset, Chat as the saved default, or a Session created or switched to Chat. The check of stored conversations runs when the Host starts, so a profile that used Chat before an update still shows it. After an explicit choice, nothing changes the switch except the person. While Chat is the default, its card stays visible and the switch is locked. Hiding Chat clears a Chat choice that waits for the next Session and moves the current blank Chat task to the default; started conversations keep their mode and its label. A custom preset that names itself and replaces `chat` keeps its own visibility and has no switch.

Default selection and the Creator entry remain available in both states. Choosing a healthy default also synchronizes the blank session on the current new-task surface. Creator starts a new task using the `cordis` preset.

A Session that already has turns and records no preset, such as an imported DeepSeek chat, shows the same picker in its composer tool row beside the model selector. It names the preset the Host composed the Session's Agent under, and a pick takes effect at once. The picker stays until a turn starts under the recorded preset; the session header then names it. While the picker is shown, the header carries no preset label. In a composer row of 620px or less the picker shows its glyph without the preset name, so the row stays on one line; the name remains its accessible name.

A notice above that picker says that the Session can switch modes before it continues, and names Standard mode and Chat mode. It appears in every such Session until the user closes it or picks a preset from the composer picker; either one is stored in the browser's `localStorage` under `dsh.agent-preset.composer-notice-dismissed` and keeps the notice away from every Session in that browser. Leaving the Session or starting a turn removes the notice without dismissing it. The notice covers part of the composer's editor, so a click on the notice focuses the editor, and that click or the first input in the editor hides the notice in that Session until the page reloads, also without dismissing it. The notice hides while the picker's menu is open, and it does not appear when the menu lacks Standard mode or Chat mode. In a composer row of 460px or less the notice starts at the row's start edge instead of centering on the picker.

Turning Coding Tools off clears all unapplied choices through the existing Developer tools subscription. Once the off value is accepted, every authenticated browser resets a saved built-in PTC or Minimal default to Standard. Saved Standard, Creator, and custom defaults (including named PTC or Minimal overrides) stay unchanged. The user can select an available preset again after turning Coding Tools off. Existing sessions keep their selected mode; New Session uses the current default. An existing mode's label remains visible even when that mode is absent from the menu. Turning Coding Tools back on does not restore the old default or cleared choice. If Standard is missing or broken, the default remains unchanged and an error is shown.

Known shipped presets offer mode details and usage examples in a read-only dialog. Minimal's guide explains image reading, automatic history compaction, and the idle-session `/compact` command. Its tabs preserve each page's scroll position; closing returns focus to the opening action. Help does not change the new-task default. The default badge replaces the card's group badge, and the preset id appears beside the title. Guide copy and examples belong to this package.

**Let the agent create a plugin** in the Plugins page's **Add plugin** arrow menu enters the same Creator flow as Settings. It submits no message and preserves unsent drafts. While the roster loads or Creator is unavailable, the menu item is disabled with an explanation. Both entries show a Toast with the reason if the Host refuses the preset switch.

Settings also lists the agent files of the authoring folder under “Your agents”, each with whether it loaded and, when it did not, why. “New agent” and “Edit agent” open an editor on the file's complete text, front matter included. Saving validates the text on the Host and reloads the folder, so a saved agent appears in the roster at once; a file that saves but cannot load, such as one naming an absent base preset, stays open with its reason. Removing an agent takes a second click. The identifier of an existing agent cannot change, because it is also the file name.

Entering Creator selects `cordis` for the receiving blank Session without changing the new-task default or Coding Tools setting. If no workspace or blank Session is bound yet, the choice waits for that binding. After the choice is applied, the Creator Session keeps its preset; a later newly created Session uses the configured default, such as Standard.

On Desktop, the optional [product analytics](../product-analytics/README.md) service receives `agent_preset_switch` when a direct mode-picker choice moves to a different built-in preset: an unbound choice counts once it is staged for the next Session, and a choice for the bound Session counts once the Host applies it. The event carries the source and target categories mapped from the preset id (`cordis` is `creator`; `chat`, `ptc`, `minimal`, and `standard` keep their ids; any other id is `other`) and the Coding Tools setting known at the choice. Custom targets, refused choices, choices the Host settles on another preset, default changes and their blank-Session synchronization report nothing, and neither does a choice made while the source mode or Coding Tools setting is unknown. Custom preset ids and names are not collected.

Parallel preset descriptions start at the same distance below their headings. Shorter descriptions leave spare space below, keeping the card footers aligned without vertically centering the descriptions.

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The Host half owns `chatEnabled`, the only configuration field of this package, and saves it through the [settings service](../../settings/settings/README.md) under its own Loader entry. `findStoredChatUse` runs once per load while the field is unset. It lists stored Sessions and decides from the cached `agentPreset`, `modelSelection`, and `turnBoundary` projections. A Session with turns, no recorded preset, and no model request is imported history. Where the cache does not answer and the header does not name Chat, it reads that log in the background and caches the projections, so each log is read once; a log it cannot read is reported and tried again at the next start. `observeChatUse` follows later use through `agent/created` and `agent-preset/selected`. A failed write is logged, and the next use tries again. The client filters the built-in Chat row in the pickers and the roster; `agentPresets/list` still returns it, and the Host still accepts `chat` for a new Session.

`agentPresets/list` supplies the roster and marks the current default, and `agentPresets/read` one declaration's YAML for the viewer; default changes write the `agent-preset-registry` settings namespace. The picker, blank-session synchronization and read-only session label use recorded preset identities; while a Session records none, the composer picker reads the preset its Agent is composed under through `agentPresets/composed`, and the composer picker shows in place of the label while the `agentPresetSelectable` projection is true and `sessionListMetadata` records a started turn. Both values change in the frame of a Session's first `turn/start`, so a new Session goes from the new-session picker to the label without showing the composer picker. Connection resets and settings updates refresh the roster. When the roster cannot be read, the session label reads `agentPresets/label` for the recorded preset's display metadata; a shipped preset keeps its localized name and a named override keeps its own.

`CreatePluginMenuItem` contributes to `plugins.add.actions` using the shared roster store. Its selection calls the owner's `onDismiss()` before the same `startCreatorDraft` callback exposed to Settings as `creatorDraft`. That callback stages `cordis` through `AgentPresetSeatController`, except when the main blank Session lists a different preset (navigation then opens another blank and leaves that one unchanged), and opens the task through `uiWorkspace.startSession` with explicit draft preservation and `agentPreset: 'cordis'`, so the Host composes the reused blank or new Session under Creator; without a target Workspace, the staged choice applies when a Session binding becomes available. The choice is consumed once applied. Both Coding Tools states use the same picker and selection store, and `AgentPresetSeat` renders refusals through the shared `Toast` component.

`AgentPresetSeatController.select()` and `apply()` return the attempt's outcome: `applied` when the Host commits the staged preset, `staged` while no Session is current, `unchanged` when busy, without a stage, for a Session whose preset is fixed or already matches, or when the Host settles on another preset, and `refused` with the bare Host reason. A started Session never takes the stage, which names the next new Session's preset; a pick made on one whose preset can still change goes to the Host directly. The chip's injected `select` reports `agent_preset_switch` from that outcome and returns only the refusal reason.

</details>

<a id="further-exploration"></a>
## Further Exploration

- [Scope](../../core/scope/README.md) — Registration isolation.
- [Agent](../../core/agent/README.md) — Session runtime.
- [Cordis](../../../docs/cordis-primer.md) — Plugin configuration and lifecycle.

<a id="model-experience"></a>
## Model Experience

Indirectly, through the selected preset, whose plugins own model-visible capabilities.

#### KV Cache effect

Selection changes affect only later tasks; existing plugins and prompts remain unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- A Session without a recorded preset whose first turn stopped before any model request counts as imported history, so it also turns the Chat switch on.
- The terminal client lists Chat regardless of this switch.
- Web edits agent files as raw text, with no structured form for the front matter. The configuration viewer stays read-only for shipped presets, and a bundle installed through Creator mode declares a new preset or overrides a shipped one by row id, replacing its complete child list.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
