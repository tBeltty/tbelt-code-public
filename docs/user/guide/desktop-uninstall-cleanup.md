# Uninstall tBelt Code

Use this guide to uninstall the tBelt Code app on macOS or Windows. Local data cleanup is optional.

## 1. Uninstall the app

Finish any commands using the app's bundled CLI. If you installed the `dsh` command through the app, first select **Manage dsh Command… → Remove** in the application menu. This removes the app's command registration without uninstalling independent CLI programs.

Quit tBelt Code, then uninstall it using your platform's procedure:

- **macOS:** Delete the app from Applications in Finder.
- **Windows:** Uninstall it through Settings → Apps → Installed apps on Windows 11, or Control Panel → Programs → Programs and Features.

## 2. Clean up local data

This step is optional. If you want to clean up local data, select the script for your platform below, then paste and run it in Terminal on macOS or PowerShell on Windows.

The scripts permanently delete the app's default home, `~/.tbelt-code`, and the app data paths listed below, including sessions, credentials, settings, plugins, and caches. If you configured `DSH_HOME`, inspect that directory separately before deleting it; the scripts still delete the default home. They keep `~/.dsh`, the home of a `dsh` command installed through npm. Isolated development and test data directories are outside this cleanup scope.

On Windows, the uninstaller normally removes the two application-data directories listed in the script but retains `~/.tbelt-code`. The script also handles those directories if uninstallation left files behind or retained app data.

::: code-group

```sh [macOS]
sh -c '
rm -rf -- \
  "$HOME/.tbelt-code" \
  "$HOME/Library/Application Support/tBelt Code" \
  "$HOME/Library/Logs/tBelt Code" \
  "$HOME/Library/Preferences/com.tbelt.code.plist" \
  "$HOME/Library/Preferences/ByHost"/com.tbelt.code.ShipIt.*.plist \
  "$HOME/Library/Caches/com.tbelt.code" \
  "$HOME/Library/Caches/com.tbelt.code.ShipIt" \
  "$HOME/Library/HTTPStorages/com.tbelt.code" \
  "$HOME/Library/Caches/tbelt-code-updater" \
  "$(getconf DARWIN_USER_CACHE_DIR)/com.tbelt.code" \
  "$(getconf DARWIN_USER_CACHE_DIR)/com.tbelt.code.helper"
'
```

```powershell [Windows]
$ErrorActionPreference = 'Stop'
@(
    (Join-Path $env:USERPROFILE '.tbelt-code'),
    (Join-Path $env:APPDATA 'tBelt Code'),
    (Join-Path $env:LOCALAPPDATA 'tbelt-code-updater')
) | ForEach-Object {
    if (Test-Path -LiteralPath $_) {
        Remove-Item -LiteralPath $_ -Recurse -Force
    }
}
```

:::

## 3. Verify cleanup

If you ran a cleanup script, confirm before reinstalling that the paths listed in it no longer exist. If the script reports an error, resolve it, rerun the script, and check all listed paths again. The Windows script stops at the first error, so later paths may remain.
