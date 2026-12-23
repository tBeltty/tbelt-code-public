---
kind: upgrade-guide
description: "The pi-ai 1.11.0 catalog removes 57 chat model entries, lowers output or context limits on six providers and drops one reasoning level on two models."
---

# pi-ai 1.11.0 model catalog changes

## Change

Upgrading pi-ai from 1.10.0 to 1.11.0 removes the following entries from the built-in chat catalog. DSH reports missing entries in stored `modelOverrides` and rejects new overrides for these IDs.

| Provider | Removed model IDs |
|---|---|
| `azure`, `openai` | `gpt-5`, `gpt-5-mini`, `gpt-5-nano`, `gpt-5-pro`, `o3`, `o3-pro` |
| `cloudflare-ai-gateway` | `claude-sonnet-4-5`, `gpt-4.1-nano`, `gpt-5`, `gpt-5-mini`, `gpt-5-nano`, `o3`, `o3-mini`, `o4-mini` |
| `github-copilot` | `mai-code-1.1-flash` |
| `huggingface` | `inclusionAI/Ling-3.0-flash`, `inclusionAI/Ling-3.0-flash-VL`, `Qwen/Qwen3.8-Flash-Next` |
| `meta` | `muse-spark-1.2-contributor`, `muse-spark-1.3-contributor` |
| `nvidia` | `mistralai/mistral-large-4-1t-a52b` |
| `opencode` | `seaglass-alpha-free`, `tidepool-alpha-free` |
| `opencode-go` | `muse-ember-1.1-free`, `muse-spark-1.2-contributor`, `muse-spark-1.3-contributor` |
| `openrouter` | `~google/gemini-hydrogen-latest`, `inclusionai/ling-3.0-flash-vl`, `meta/muse-ember-1.1:free`, `meta/muse-spark-1.2-contributor`, `meta/muse-spark-1.3-contributor`, `z-ai/glm-4.5`, `z-ai/glm-4.5v`, `z-ai/glm-5-turbo` |
| `together` | `Qwen/Qwen3.6-Plus`, `Qwen/Qwen3.7-Max`, `Qwen/Qwen3.7-Plus`, `Qwen/Qwen3.8-Flash`, `Qwen/Qwen4-Max` |
| `vercel-ai-gateway` | `meta/muse-spark-1.2-contributor`, `meta/muse-spark-1.3-contributor`, `minimax/minimax-m2.7`, `moonshotai/kimi-k2`, `openai/o1`, `openai/o4-mini`, `thinkingmachines/inkling` |
| `zai` | `glm-4.7`, `glm-5-turbo`, `glm-5.2`, `glm-5.2-highspeed`, `glm-5.3-highspeed` |

An explicit `models` entry containing only a removed ID loses its catalog defaults. Catalog removal alone does not establish whether the endpoint still serves the model.

Some models that stay in the catalog report lower limits. `maxTokens` decreases on `baseten` for `meta-models/muse-spark-open`, `moonshotai/Kimi-K3`, `moonshotai/Kimi-K3.1-Pro`, `zai-org/GLM-5.2`, `zai-org/GLM-5.3`, `zai-org/GLM-5.3-Fast` and `zai-org/GLM-5.4`, and on both Cloudflare providers for DeepSeek V4.1 Flash 1017. On `vercel-ai-gateway`, `thinkingmachines/inkling-2-small` has a lower `maxTokens` and `google/gemma-4-31b-it` a lower `contextWindow`. On `openrouter`, `maxTokens`, `contextWindow` or both decrease for 18 models, including `deepseek/deepseek-chat`, `google/gemini-flash-latest` under its `~` alias, `meta/muse-ember`, `openrouter/auto`, `qwen/qwen4-35b-a3b`, `z-ai/glm-5` and `z-ai/glm-5.1`. On `huggingface`, the `contextWindow` of `nvidia/NVIDIA-Nemotron-3.5-Lightning-30B-A3B-BF16` decreases to 262,144 tokens.

On `google`, `gemini-flash-latest` loses `minimal`. On `radius`, `mistral-large-4` loses `off`. Requests specifying an unsupported level fail before dispatch.

## Migration

1. In Settings → Models, check each affected provider. Replace removed IDs in your default model, presets and affected Sessions. DSH does not substitute another model automatically.
2. In `cordis.patch.yml` and other profile patches, remove stale `providers.<provider>.modelOverrides.<id>` entries and update `providers.<provider>.models`. To keep a model the endpoint still serves, confirm its protocol and capabilities and [configure a custom route](../../../../packages/llm/llm-pi-ai/README.md) if necessary.
3. Check explicit `maxTokens`, `contextWindow` and `reasoning` settings against the selected model. Restart the profile, check for model diagnostics and send a short prompt on each affected route.
