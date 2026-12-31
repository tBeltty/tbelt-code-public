---
kind: upgrade-guide
description: "@deepseek-ai/dsh-agent-tool-presentation is deprecated and logs a warning; custom presets and profiles can mount the native or PTC root registry directly."
---

# Mount the tool registry directly

## Change

`@deepseek-ai/dsh-agent-tool-presentation` is deprecated. tBelt Code still ships it, so existing profiles and presets that use the selector load without edits; each mounted row logs one warning. Upstream DSH removed the package. With the selector, a PTC preset can use inherited native tools while the runtime is missing. The direct PTC row keeps the preset unavailable until the runtime arrives.

## Migration

These steps replace the deprecated selector and stop its warning.

1. Find each `@deepseek-ai/dsh-agent-tool-presentation` declaration in `cordis.yml`, `cordis.patch.yml` or plugin code. Select the registry that matches its `config.mode`.

   | Old `config.mode` | Registry package | Host row ID |
   |---|---|---|
   | `native` | `@deepseek-ai/dsh-tool-registry-native` | `tool-registry-native` |
   | `ptc` | `@deepseek-ai/dsh-tool-registry-ptc` | `tool-registry-ptc` |

2. Declare the registry directly in the original scope. If a plugin mounts the selector with `ctx.plugin()` in `apply`, remove that call and the selector import. Do not mount the PTC registry inside another plugin. The preset loader can miss its `ptcRuntime` dependency and allow inherited native calls.

   - **Host with the base bundle.** Remove the selector row and reuse the existing roots. Set `disabled: false` on the selected row and `disabled: true` on the other. Do not insert a second root.
   - **Host without the base bundle.** Replace the selector with one registry row in the profile. Use the matching host ID above. Startup checks required entries by ID. A custom ID can leave a missing runtime as a warning.
   - **Preset.** Replace the selector in that preset’s `plugins` list. Keep its row ID. Presets without a root inherit the nearest root.

3. When replacing a row, remove `config.mode` and change `name` in the declaration or `insert` that creates it. An override can check `name` but cannot rename the plugin. Update or remove patches that refer to the old ID, name or mode.
4. Replace the selector dependency in `package.json` with the registry packages your bundle or plugin loads. Match the installed DSH version. Keep `@deepseek-ai/dsh-tools` on the host. It rejects the `mode` field.
5. For PTC, the host must supply `systemPrompt` and a TypeScript `ptcRuntime`. Programs that run for an agent also need `workingDirectory`. The base bundle provides these services through `@deepseek-ai/dsh-system-prompt`, `@deepseek-ai/dsh-ptc-runtime-node` and `@deepseek-ai/dsh-working-directory`.
6. Restart the profile. If a preset reports `waiting for ptcRuntime`, enable the provider on the host. Reload the Web page or restart Desktop to refresh the preset list before retrying. Run a tool and verify a direct call for native or a `run_code` call for PTC.
