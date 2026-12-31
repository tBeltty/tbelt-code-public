# Go back to the previous version

Version 0.4 rewrites two files the first time it starts: your workspaces and your scheduled tasks. Version 0.3.0-rc.4 cannot read the new files. tBelt Code saves a checked copy of both before it rewrites them, and you put those copies back by hand.

## What you lose

- Workspaces and scheduled tasks that you created or changed after the update.
- The place of newer conversations. Conversations stay on your computer, but those you started after the update no longer belong to a workspace. Version 0.3.0-rc.4 lists them under **Ungrouped** in the sidebar. A group there can start closed; select its name to open it.

## 1. Quit tBelt Code

Quit the app from its menu, not only its window. If you run `dsh`, stop it too. A running version writes the files again and undoes the next step.

## 2. Put the copies back

The copies are in `storages/migration-copies` inside the data folder. The data folder of the app is `.tbelt-code` in your home folder; the `dsh` command from npm uses `.dsh`. If you set `DSH_HOME`, use that folder.

Each name has the file, the time of the copy in UTC, and the version of its content, as in `workspace.20270104T101500000Z.v2.json`. The commands take the newest copy of each file and keep the current file beside it with the ending `.v3`.

::: code-group

```sh [macOS and Linux]
cd "${DSH_HOME:-$HOME/.tbelt-code}/storages"
for name in workspace schedule; do
  copy=$(ls migration-copies 2>/dev/null | grep "^$name\." | sort | tail -n 1)
  [ -n "$copy" ] || continue
  mv "$name.json" "$name.json.v3"
  cp "migration-copies/$copy" "$name.json"
done
```

```powershell [Windows]
$ErrorActionPreference = 'Stop'
$data = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.tbelt-code' }
Set-Location (Join-Path $data 'storages')
foreach ($name in 'workspace', 'schedule') {
    $copy = Get-ChildItem "migration-copies\$name.*.json" -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
    if ($null -eq $copy) { continue }
    Move-Item "$name.json" "$name.json.v3" -Force
    Copy-Item $copy.FullName "$name.json"
}
```

:::

A file without a copy was never rewritten, so it needs no change.

## 3. Install the previous version

Download version 0.3.0-rc.4 for [macOS](https://bucket.tbelt.online/dsh-desk/bin/mac-arm64/tbelt-code-0.3.0-rc.4.20261229.2125-mac-arm64.dmg), [Windows](https://bucket.tbelt.online/dsh-desk/bin/win-x64/tbelt-code-0.3.0-rc.4.20261229.2125-win-x64.exe) or [Linux](https://bucket.tbelt.online/dsh-desk/bin/linux-x64/tbelt-code-0.3.0-rc.4.20261229.2125-linux-x64.AppImage). Install it and open it. Your workspaces and tasks are as they were before the update.

If you update again later, the app saves a new copy first. It always keeps the first copy and the two newest ones.
