---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-09-17-permission-decision-event

## Summary

Adds the log-only permission/decision session event, appended by packages/guard/permission-rules for a deny or ask decision the permission engine reaches on a tool call (a rule-table match or the destructive-command classifier).

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-09-17-permission-decision-event
baseline: false
changes:
  - root: "event:permission/decision"
    previous: null
    after: "9e70912dd0ffe301dc8c6ac6b47173d557b5355544f7391316c2f2a9732fbbe5"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

New event type; no existing record is affected. Older readers that do not know this event ignore it as an unrecognized log-only event, matching sandbox/mode and approval/asked's own precedent; it carries no surfaceOp and never enters the model transcript.

<a id="verification"></a>
## Verification

npx vitest run packages/guard: 115 tests passed, including permission-engine.spec.ts's real-composition assertions that this event is appended on a deny, an ask (rule-table and destructive-command paths), and an explicit allow override, and is NOT appended on an unmatched default allow.

<a id="dev-note"></a>
## Dev Note

None.
