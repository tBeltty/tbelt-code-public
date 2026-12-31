---
kind: upgrade-guide
description: "Removing or reloading Auto review moves its open Sessions to a preset that asks for permission instead of Full access."
---

# Removing Auto review leaves its Sessions asking for permission

## Change

- Removing or reloading the Auto review plugin while the application runs used to move its open Sessions to Full access, which never asks. They now move to a preset that asks: the default preset for new Sessions when that one asks, otherwise the first configured preset that does.
- The sandbox of those Sessions changes with the preset, so the persistent terminals their agents opened are closed first, also those with a command running. The application does not ask before it closes them. A terminal the person took over in the sidebar stays open.
- A Session whose approval policy was `never`, such as a delegated child or an unattended run, keeps `never` under the confined sandbox of that preset.
- `ctx.permissionPresets.askingPreset` returns the preset, and throws when no configured preset asks. In that case the Session keeps its file access, asks for permission, and the log names it.

Affected: people who remove Auto review with Sessions open, and unattended runs that reload it.

## Migration

1. To keep Full access in a Session after removing Auto review, select Full access in the permission menu of that Session.
2. Finish the work in persistent terminals of Auto Sessions before you remove or update the plugin.
