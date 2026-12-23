---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-09-19-context-clear-event

## Summary

Adds the log-only `context/clear` event, appended once per manual `/clear`, carrying the shadowed surface span and a heuristic token-price estimate ahead of the surface `replace` it prices.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-09-19-context-clear-event
baseline: false
changes:
  - root: "event:context/clear"
    previous: null
    after: "66c8fa7e042525d239239b4f6f91fafa5f017cb41541834439e662be4815ed22"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

Purely additive: `context/clear` is a new event type with no prior generation, so there is no existing persisted record whose shape changes. An older reader that does not recognize `context/clear` treats it like any other unknown event type it already tolerates; it carries no `surfaceOp` and is never required-on-read.

<a id="verification"></a>
## Verification

npx vitest run packages/session/command-clear: 6 tests passed, including command-clear.spec.ts's assertion that a manual clear appends context/clear with the correct shadowedRange/shadowedSeqs before the surface replace event.

<a id="dev-note"></a>
## Dev Note

None.
