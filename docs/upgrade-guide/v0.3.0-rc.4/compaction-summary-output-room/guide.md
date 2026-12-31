---
kind: upgrade-guide
description: "@deepseek-ai/dsh-compaction-basic no longer sends a summary request whose input leaves less than minSummaryTokens of output in the summary model's context window; the default minimum shrinks with the policy's headroom, and an explicit minSummaryTokens must fit the window."
---

# `@deepseek-ai/dsh-compaction-basic` checks a summary request against the summary model's context window

## Change

`@deepseek-ai/dsh-compaction-basic` sent every summary request with the configured `maxTokens` as its output cap, whatever the size of its input.

It now estimates the input first. With `W` the context window of the model that writes the summary, the output cap is `min(maxTokens, room − margin)`, where `room = W − input` and `margin = min(32768, room ÷ 4)`. When that cap is below the new `minSummaryTokens` key, the request is not sent: compaction cuts the middle of long tool results in the request, then leaves the oldest messages out of it, and fails when the newest messages alone still do not fit. `minSummaryTokens` defaults to the smallest of `16384`, `maxTokens`, and half of the room that the configured headroom or threshold frees, so a policy written for an earlier release keeps summarizing. A model whose adapter declares no context window is not checked.

With the default settings the pressure threshold leaves at least 32,768 tokens of room, so a compaction under pressure still summarizes the whole history unless one step grew it by more than about 10,000 tokens; only the cap it sends can be lower. This affects model policies for small windows, whose summaries can be shorter than `maxTokens`. A policy with an explicit `minSummaryTokens` that needs more room than its pressure threshold leaves is rejected when its model is first used, as the [pressure-trigger guide](../../v0.4.0-alpha.1/compaction-pressure-trigger/guide.md) describes.

`compaction/summary.maxTokens` in the session log records the cap that was sent, which can be below the configured value.

## Migration

1. No edit is needed for a policy without `minSummaryTokens`. Before you set that key for a small-window model, compare `ceil(minSummaryTokens × 4 ÷ 3)` with the room its pressure threshold leaves, `W − threshold`, and choose a value whose result is not larger:

   ```yaml
   - name: '@deepseek-ai/dsh-compaction-basic'
     config:
       modelPolicies:
         - provider: local
           model: small-context
           headroomTokens: 4096
           maxTokens: 4096
           minSummaryTokens: 1024
   ```

   An explicit `minSummaryTokens` above the `maxTokens` it applies to fails plugin load.

2. Run a session on that model past its threshold, or run `/compact`, and read the `compaction/summary` event in the session log. Its `maxTokens` is at least `minSummaryTokens`, and it has no `omittedSeqs` property when the summary read the whole history. A request that still does not fit fails with `summarization input of about … tokens leaves fewer than … output tokens in the …-token context window of <provider>/<model>`.
