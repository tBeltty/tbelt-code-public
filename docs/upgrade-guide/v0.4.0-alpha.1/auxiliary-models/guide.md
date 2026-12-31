---
kind: upgrade-guide
description: "Auxiliary model settings take over the title and Timeline overrides, which still apply with a warning, and replace the two paid translation providers."
---

# Move auxiliary requests to `auxiliary-model`

## Change

Session titles, Timeline reports and model translation now read shared auxiliary model settings. In tBelt Code, automatic selection follows the conversation's model, so a stored DeepSeek key alone sends no text to DeepSeek. Choosing another model changes which provider receives conversation content and bills the request. Auto review keeps using the primary model by default. Both title strategies share one setting.

The existing [session log upload setting](../../../../packages/session/session-log-deepseek/README.md#configuration) still applies when the auxiliary and primary models use different providers. Even a title request to DeepSeek can include pending session events and environment details. To disable this extra upload, set `config.enabled` to `false` on the `session-log-deepseek` entry. This leaves the task input and model choice unchanged.

The title provider’s `provider` and `model`, and `timeline-experimental`’s `reportReasoningEffort`, apply with a warning until the task’s `auxiliary-model-<task>` row sets the same field. An unsupported `reportReasoningEffort` falls back to the adapter’s default with a warning. Non-default retired translation limits also block translator activation to preserve request deadlines and output limits.

## Migration

1. To stop the warnings, in `cordis.patch.yml` move the title provider’s `provider` and `model` pair to `config.model` on `auxiliary-model-session-title`. Move `timeline-experimental`’s `reportReasoningEffort` to `config.reasoningEffort` on `auxiliary-model-timeline-report`. Set the task’s model to `primary` to follow the current conversation’s model, `auxiliary` for the shared model or a provider and model pair for a fixed choice. An unsupported explicit task effort fails before dispatch. Titles and translations default to the lowest supported effort. The shared `auxiliary-model` row takes `model`, `reasoningEffort` and ordered `candidates` directly under `config`. Its `model` accepts `automatic` or a provider and model pair. Custom TypeScript title providers call `bindSessionTitleModel(ctx)` at startup and replace `selectReasoningEffort` in `SessionTitleLlmPreparedRequest` with the returned `slot`.
2. Replace `deepseek-account` or `deepseek-official` with `llm` in the `provider` field of both `translator` and `cot-translation` where present. Leave `bing` and `google` unchanged. Rename `translator` fields `deepseekTimeoutMs` and `deepseekMaxOutputTokens` to `llmTimeoutMs` and `llmMaxOutputTokens`. TypeScript consumers use `LlmTranslationSpec` and the literal `llm` in place of `PaidTranslationSpec` and `PaidTranslationProvider`.
3. This example keeps API-key Flash translation with thinking off. Substitute your previous title model and Timeline effort. Omit the effort if unset. Use `deepseek-account` for account Flash. Each patch replaces its target row’s entire configuration.

   ```yaml
   - id: auxiliary-model-session-title
     config: { model: primary }
   - id: auxiliary-model-timeline-report
     config: { model: primary, reasoningEffort: low }
   - id: auxiliary-model-translation
     config:
       model: { provider: deepseek-official, model: deepseek-flash }
       reasoningEffort: 'off'
   ```

4. Run `dsh web --dump-config` to check explicit overrides. The dump omits schema defaults. If `auxiliary-model` has no `config.model`, it uses `automatic` at request time. Verify the default in **Settings → Models** and each task in **Plugins**. For model translation, set **Translation service** to **Selected model** and save. Reusing a paid translation requires the same provider, model, output limit and explicit `off` effort. Omitting the effort can trigger a new paid request.
