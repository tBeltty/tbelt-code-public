---
kind: upgrade-guide
description: "Web and Desktop offer the built-in Chat preset only once the profile uses it, or after its switch is turned on."
---

# Chat mode appears with use

## Change

Web and Desktop used to list the built-in `chat` preset in the mode pickers and in Settings from the start. They now hide it until the profile uses it. A stored conversation recorded under Chat, an imported conversation that records no preset, Chat as the saved default, or a Session created or switched to Chat turns it on. The Host saves that as `chatEnabled: true` on the `ui-agent-preset` entry of the profile patch.

Profiles that already hold Chat conversations or imported ones keep the mode after the update. The Host checks them at startup and saves the preference by itself. Conversations without cached projections are read in the background, so the mode can appear a moment later on that first start.

`agentPresets/list` still returns `chat`, and the Host still accepts it for a new Session. The terminal client lists it as before. A custom preset that names itself and replaces `chat` stays visible.

## Migration

1. To show Chat without using it first, turn on **Offer Chat mode** in **Settings → Agent presets**. To hide it, turn the switch off; if Chat is the default, choose another default first.
2. To fix the choice for a deployment, set the field in `cordis.patch.yml`. An explicit value also stops the check of stored conversations at startup.

   ```yaml
   - id: ui-agent-preset
     config: { chatEnabled: true }
   ```

3. Open a new Session and check that the picker lists Chat mode as chosen.
