---
kind: upgrade-guide
description: "dsh --version now prints the product name before the version."
---

# `dsh --version` prints `tBelt Code <version>`

## Change

In v0.2.0-rc.2, `dsh --version` and `dsh -V` printed only the version, such as `0.2.0-rc.2`.

From the next release they print the product name and the version on one line, such as `tBelt Code 0.2.0-rc.2`. The version itself is unchanged. This affects scripts that compare the whole output to a version string. App flags after a profile name, such as `dsh web --version`, still belong to that app.

## Migration

1. Read the version from the last word of the line, for example `dsh --version | awk '{ print $NF }'`.
2. Confirm: `dsh --version | awk '{ print $NF }'` prints the bare version.
