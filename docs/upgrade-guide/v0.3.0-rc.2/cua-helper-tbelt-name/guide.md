---
kind: upgrade-guide
description: "The macOS Computer use helper appears as tBelt Code in System Settings, and its application file is renamed to match."
---

# Computer use helper named tBelt Code

## Change

The macOS Computer use helper was `DSH Computer Use.app`, or `DSH Computer Use Dev.app` for source builds. It is now `tBelt Code.app` and `tBelt Code Dev.app`, and System Settings lists it as **tBelt Code** or **tBelt Code Dev**. The bundle identifiers stay the same, so release builds keep their Accessibility and Screen Recording grants. Source builds use an ad hoc signature by default and may ask for both permissions again after the rebuild, as after any helper rebuild.

## Migration

1. If a `helperPath` setting or the `DSH_CUA_HELPER` variable names `DSH Computer Use.app/Contents/MacOS/dsh-cua-native` or the `Dev` variant, change it to the matching `tBelt Code.app` path, or remove it to use automatic preparation.
2. Restart tBelt Code, call Computer use, and confirm that the plugin page shows both permissions as allowed for `tBelt Code.app`.
3. Remove an old `DSH Computer Use` entry from the Accessibility and Screen Recording lists only when no other installed version still uses it.
