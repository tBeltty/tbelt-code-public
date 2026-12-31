---
kind: upgrade-guide
description: "Computer Use profiles must now opt in before requesting system mouse or keyboard input."
---

# Explicit system input requires opt-in

## Change

On macOS and Windows, profiles that omit `blockSystemInput` now block explicit system input. The model no longer sees `useSystemInput`, and programs that pass this option fail before the agent can request permission. This also applies to profiles with `requireSystemInputApproval: false`.

## Migration

1. To allow requests again, turn on **Allow requests to use the system mouse and keyboard** in the Computer Use plugin details, or set `blockSystemInput: false` on the existing `ui-cua` entry in the profile’s `cordis.patch.yml`. If the native provider explicitly sets `blockSystemInput`, that setting takes precedence. To use the switch, move the field and its value from the native provider to `ui-cua`.
2. Call `cua.getCapabilities()` and confirm that the returned `systemInput` field is `true`. The agent asks before each use of system input; [`requireSystemInputApproval: false` has no effect](../../v0.4.0-rc.2/computer-input-always-asks/guide.md).
3. If you call `CuaBackend.getGuidance(kind, systemInput)` directly, pass the effective system-input capability as the second argument. Provider callbacks that use the same instructions for both modes can ignore it.
