---
kind: upgrade-guide
description: "The acp profile starts Sessions with the profile's default model instead of a fixed DeepSeek model."
---

# The `acp` profile uses the default model of the profile

## Change

- The `acp` row of `@deepseek-ai/dsh-acp-app` no longer names `deepseek-official` and `deepseek-v4-flash`. New Sessions use the `agent-default-model` row of the profile, including its reasoning effort.
- A profile that never set a default model gets an error from `session/new` that names the row to edit. Before, it sent the conversation to DeepSeek when a DeepSeek key was present.
- A `provider` and `model` on the `acp` row still take the place of the profile's default. Resumed Sessions keep the model they recorded.

Affected: scripts and subagent configurations that start `dsh --profile acp` and relied on the DeepSeek model.

## Migration

Add this row to `$DSH_HOME/profiles/acp/cordis.patch.yml`. The values below keep the previous model:

```yaml
- id: agent-default-model
  config:
    provider: deepseek-official
    model: deepseek-v4-flash
```
