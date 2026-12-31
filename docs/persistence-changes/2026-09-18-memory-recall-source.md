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
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "27df4f4a2b60072b2135b4a31e2bca72042ac099baf124508069ab3be4997a6c"
    decision: same-version
  - root: "event:developer/message"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "4a5b9b318f35541aacde0e543ff280b6be801f74dda86070ba952aeab68a6b58"
    decision: same-version
  - root: "event:session/title-llm-request"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "d86789a0ed98c353dad6672c7658fb4cea11d6515b32dc97a4c1054b635e60d6"
    decision: same-version
  - root: "event:subagent/catalog"
    previous: "2026-11-02-subagent-catalog-names"
    after: "7e6d3fe7b26f3a308d4c1bb4c2a99b82b36c7b0fef5aa4eea683ea6a6d5bdb92"
    decision: same-version
  - root: "event:user/message"
    previous: "2026-12-16-browser-screenshot-css-viewport"
    after: "900d52736021464146c1e7bc34dbc99f563874a953c4923b657bac99d598081f"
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
