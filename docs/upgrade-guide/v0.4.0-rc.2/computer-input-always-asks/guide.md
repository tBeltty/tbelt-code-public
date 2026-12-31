---
kind: upgrade-guide
description: "No setting turns off the approval of system mouse and keyboard input; Windows scrolls through accessibility unless the program asks for the system mouse."
---

# System input always asks, and Windows scrolls without the mouse

## Change

- `requireSystemInputApproval: false` no longer has an effect on macOS, on Windows, or through the `cua-mcp` server. Each call with `useSystemInput: true` asks the user. The profile still loads, and the log says that the setting is ignored.
- On Windows, `scroll` used to send the wheel with the system mouse, even with system input off. It now scrolls the control at that point through UI Automation. The pointer stays where it is, and the window can be covered.
- When no control at that point scrolls through UI Automation, `scroll` fails with `SYSTEM_INPUT_REQUIRED` and nothing scrolls. On Windows, `scroll` accepts `useSystemInput: true` to send the wheel with the system mouse. Like every system input, it needs the setting that allows requests and an approval for each call. macOS still rejects the option for `scroll`.
- The provider option `systemInputMethods` of `CuaBackend` is now `systemInputScroll`, a boolean.

Affected: unattended runs that used system input without a person, Windows programs that scroll applications without UI Automation support, and plugins that call `installCua`.

## Migration

1. Remove `requireSystemInputApproval` from the native provider. For an unattended run, use window-directed input and accessibility actions, which do not ask for system input.
2. In a Windows program, handle `SYSTEM_INPUT_REQUIRED` from `scroll`: use another action, or repeat the call with `useSystemInput: true` when a person can approve it.
3. In a plugin that passes `systemInputMethods: ['scroll']`, pass `systemInputScroll: true` and accept `useSystemInput` on `scroll` in the helper.
