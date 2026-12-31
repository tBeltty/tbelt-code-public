---
description: "Records a persistence type transition and its compatibility acknowledgement."
kind: persistence-change
---

# 2026-12-10-environment-change-event

## Summary

Adds the `environment/change` event, which names by id the saved environment a Session follows.

## Table of Contents

- [Declaration](#declaration)
- [Compatibility](#compatibility)
- [Verification](#verification)
- [Dev Note](#dev-note)

<a id="declaration"></a>
## Declaration

```yaml persistence-change
schemaVersion: 1
id: 2026-12-10-environment-change-event
baseline: false
changes:
  - root: "event:environment/change"
    previous: null
    after: "720aefd2d82ed70bd3a7093188afe277772270dfebdf9b7fe7d4b01403965fda"
    decision: same-version
```

<a id="compatibility"></a>
## Compatibility

The event is new and no stored record changes: `workspace-root/change` keeps its fields and their meaning. A Session whose log holds no `environment/change` follows no saved environment and has no other directory, which is how every earlier log reads. Live appends mark the event `ignorable: true` (`IGNORABLE_SESSION_EVENT_TYPES`), because a log without it reads as a Session that follows no environment. A reader that does not know the type, such as 0.3.0-rc.4, keeps the record and opens the Session without the environment. A log that an upstream build wrote without the marker stays readable here and is refused by those earlier readers. The event carries only the environment id. The environment's directories stay in the `workspace` storage domain, and a reader that does not find the environment there gives the Session no other directory, which never widens what the Session may write.

<a id="verification"></a>
## Verification

pnpm exec vitest run packages/session/session-environment: 47 tests passed, including the same record read from the whole log and from a checkpoint plus the events after it, a Session that a workspace accounts recording the environment at the first step of a turn, a subagent's Session recording the environment its creator's log names, a Session without the event following none, and a Session whose environment is no longer stored keeping the record without other directories. `pnpm --silent run verify-persistence-changes --json` reports the same digest after the declaration moved to `@deepseek-ai/dsh-session-environment`.

<a id="dev-note"></a>
## Dev Note

None.
