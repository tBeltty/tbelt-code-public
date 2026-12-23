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
    previous: "2026-09-16-session-format-v4"
    after: "86371358ce8c4511991a16a929e4a9d139dc373a939b606c74028531b050306e"
    decision: same-version
  - root: "event:assistant/message"
    previous: "2026-09-16-session-format-v4"
    after: "9eaad30b7ce356126190ae02cf8ac4fc6bdb6b36d952f1de042e64b9b11c7f34"
    decision: same-version
  - root: "event:llm/retry"
    previous: "2026-09-14-image-offload"
    after: "4d635553a17c2d0e748347391caa579a1893a8fd8b20d721f4b1bc71ee61fa1d"
    decision: same-version
  - root: "event:turn/end"
    previous: "2026-09-16-session-format-v4"
    after: "8be02e5abb0197aff95b477fcfdea115167ccd8ef5df8e2375225c9580e27272"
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
