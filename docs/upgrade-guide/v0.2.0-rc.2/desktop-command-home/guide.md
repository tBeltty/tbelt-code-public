---
kind: upgrade-guide
description: "The dsh command installed by Desktop now defaults DSH_HOME to ~/.tbelt-code, the home Desktop uses."
---

# The Desktop-installed `dsh` command uses `~/.tbelt-code`

## Change

In v0.2.0-rc.2, the `dsh` command that Desktop installs through Manage dsh Command… resolved an unset `DSH_HOME` to `~/.dsh`, while the Desktop application itself used `~/.tbelt-code`. The command therefore saw different profiles, sessions and credentials, and `dsh plugin --profile desktop` could not find the Desktop profile unless `DSH_HOME` was set by hand.

From the next release, the installed `dsh` command, and the new `tbelt` and `dsh-tui` aliases that run `dsh terminal`, default an unset or blank `DSH_HOME` to `~/.tbelt-code`. An explicit non-blank `DSH_HOME` is unchanged. The npm CLI still defaults to `~/.dsh`.

Sessions or profiles you created with the Desktop-installed command under `~/.dsh` are no longer found by default.

## Migration

1. To keep using the old home with the installed command, export it in your shell startup file: `export DSH_HOME="$HOME/.dsh"` (PowerShell: `$env:DSH_HOME = "$HOME\.dsh"`).
2. Or copy what you need from `~/.dsh` into `~/.tbelt-code`.
3. Confirm: `dsh plugin --profile desktop list` lists the Desktop profile's plugins after Desktop has run once and been quit.
