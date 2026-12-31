---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-22-llm-failure-spend-limits

## Summary

Adds the optional `spendLimits` field to `LlmFailure`: the spending limits a refused model step had reached, each with its scope, spend and limit in US dollars.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-22-llm-failure-spend-limits
baseline: false
changes:
  - root: "event:assistant/attempt"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "344fc3fec3b455b0ee38a24ad46e0f058c334583850d2a628295459165219402"
    decision: same-version
  - root: "event:assistant/message"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "0e3342c68c6b82e41b4adccd3bfa8110af524726d1375433ebe81e956e0b0934"
    decision: same-version
  - root: "event:llm/retry"
    previous: "2026-12-21-response-identifiers"
    after: "d68df1bd7ee4c3eb59a5fdc44d46d918623e8fd675e6fba61d71351d68ca14e8"
    decision: same-version
  - root: "event:turn/end"
    previous: "2026-12-21-response-identifiers"
    after: "37f0598184a572735ad01144e151df56585494ba2c664c1d7a2ad8df3ae1f2de"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Existing records remain valid and have no `spendLimits`; clients then show the recorded English `message`, as before. Older readers ignore the field and keep showing `message`, which is still written in full. No reader uses the field for replay, retries, or authority: only the Web chat and the terminal client read it, to state the refusal in the language of the app. Only failures with code `SPEND_LIMIT` carry it.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/llm/llm/tests/service.spec.ts packages/guard/spend-budget packages/guard/command-budget packages/client/ui-chat packages/terminal-client/views: all tests passed, including the recorded refusal, the four languages in both clients, and a record without the field.

<a id="dev-note"></a>
## Dev Note

None.
