---
kind: upgrade-guide
description: "Session logs go to DeepSeek only with `upload: true` on the `session-log-deepseek` row; the earlier `enabled` key no longer counts."
---

# Session log upload needs an explicit choice

## Change

`session-log-deepseek` adds the session log to requests that reach the official DeepSeek API. The log holds message text, tool arguments and results, and workspace paths.

| | Before | Now |
|---|---|---|
| Option | `enabled` | `upload` |
| Row without the option | Uploaded the log | Uploads nothing |
| Row with `enabled: true` | Uploaded the log | Uploads nothing |

The shipped profiles already turned the upload off. It ran when a profile or home patch replaced the configuration of that row without `enabled: false`, for example to set only `maxBytes`, or when a composition mounted the plugin without configuration. This applies to every way of running tBelt Code, including `dsh --profile headless` and the native DeepSeek adapter added by hand.

Logs that a model endpoint accepted before the update stay there. The new default stops later uploads only.

Affected: profiles, home patches and SDK compositions that name `session-log-deepseek`.

## Migration

1. To keep sending session logs, set `upload: true` on the `session-log-deepseek` row, in place of `enabled: true` if it is there.
2. To send none, remove the `enabled` key.
