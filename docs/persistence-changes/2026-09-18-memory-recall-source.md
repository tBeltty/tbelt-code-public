---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-09-18-memory-recall-source

## Summary

Adds the `memory-recall`, `repo-map` and `clear-checkpoint` message sources, optional per-entry attribution on snapshot sections, and version 3 `subagent/catalog` facts for named one-shot children. The `im` source leaves the declared vocabulary because its producer is not part of this repository.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-09-18-memory-recall-source
baseline: false
changes:
  - root: "event:agent/inbox/spliced"
    previous: "2026-11-25-latest-reminder-source"
    after: "6eb5b16a18368ee99093a529b5d1d20bffc7ef87fa0548dd5664138cefb2d603"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "6bff8ed7f771c9b2a942552ef765f546de365b93e6ff8b29e9dcfdb8c4c9badd"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-11-25-latest-reminder-source"
    after: "88768d0fde518f835ebf1b35b33e6210cf5a4ddf49306319d17ab66ad084caf4"
    decision: same-version
  - root: "event:subagent/catalog"
    previous: "2026-11-02-subagent-catalog-names"
    after: "7e6d3fe7b26f3a308d4c1bb4c2a99b82b36c7b0fef5aa4eea683ea6a6d5bdb92"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-11-25-latest-reminder-source"
    after: "0f093878346d89f8e36c4aa28cb67810d292eda5ff289740fe496346f96148cb"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Message sources: a reader admits any non-empty producer-owned `kind` other than the retired `plugin` wrapper and preserves an unknown kind with its JSON metadata, so an older reader restores and derives a message from `memory-recall`, `repo-map` or `clear-checkpoint`, and this reader does the same for a stored `im` message. No reader derives validation, replay or authority from these kinds; without `clear-checkpoint`, only the `/cleared` listing misses the cleared text. Snapshot sections: `entries` is optional and additive, old records never carry it, and readers of the section text ignore it. Subagent catalog: every version 0, 1 and 2 payload and every earlier version 3 payload keeps its schema and meaning. A reader that admits version 3 only for continuable and external children rejects a named one-shot fact instead of misreading it, as it does for any unknown payload version.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/session/session-persistence-jsonl/tests/native-source-admission.spec.ts packages/session/session-format-v3-to-v4: 439 tests passed, including the restore of external attribution and its JSON metadata without an installed producer. The memory packages passed 60 tests, dsh-repo-map 28 and dsh-command-clear 13. pnpm exec vitest run packages/subagent/subagent: 901 tests passed, including the version 3 catalog facts and the refusal of invalid ones.

<a id="dev-note"></a>
## Dev Note

None.
