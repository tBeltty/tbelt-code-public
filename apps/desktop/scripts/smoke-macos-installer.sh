#!/usr/bin/env bash
# Install the macOS disk image the way a person does, and check that the app opens.
#
# Mounts the image read-only, checks that it carries its window layout, picture, volume icon and Applications link,
# copies the application to an empty folder, detaches the image, checks the code signatures of the copy and of the
# Computer Use helper inside it, which must come from the same signer, and starts the copied application with an empty
# data directory. It passes when the application records that its local server
# answered and its window loaded the workspace, and is still running afterwards. The application gets no account and
# no API key, and its proxy settings point at a closed port, so opening it
# cannot depend on an outside service. It does not cover Gatekeeper: a build machine's file has no download
# quarantine, so the approval a user gives an unsigned build in System Settings is not exercised.
#
# Usage: smoke-macos-installer.sh <image.dmg> | --self-test
# --self-test runs the same check on small stand-in applications: it must accept one that opens and one whose
# helper process outlives it, and reject an image without a volume icon, an application without the Computer Use helper,
# one whose helper was altered, one that reports a failure, one that exits, one that closes after opening, and one that
# never reports.
# Environment: SMOKE_TIMEOUT  seconds to wait for the workspace (default 180)
#              SMOKE_SCREENSHOT  file for a picture of the screen with the application open (default none);
#              the window of the disk image goes to the same name with "-disk" before the extension, and the View
#              menu with the effect of its commands to names with "-view" and the step
#              SMOKE_HELPER  set to 1 to also start the installed Computer Use helper, which copies itself to
#              ~/Library/Application Support; for build machines only (default off)
set -euo pipefail

fail() { echo "smoke-macos-installer: $*" >&2; exit 1; }

# Open the image as a double click does and picture its Finder window. The picture is evidence for a person, so a
# failure only warns.
picture_window() {
  local image=$1 picture=$2 volume
  volume=$(hdiutil attach -readonly -noautoopen "$image" | sed -n 's#^.*\(/Volumes/.*\)$#\1#p' | tail -n 1) || true
  if [[ -z "$volume" ]]; then echo '::warning::smoke-macos-installer: the disk image did not mount for its picture'; return; fi
  { open "$volume" && sleep 5 && screencapture -x "$picture"; } || echo '::warning::smoke-macos-installer: the window of the disk image could not be captured'
  hdiutil detach -quiet "$volume" || hdiutil detach -quiet -force "$volume" || echo '::warning::smoke-macos-installer: the disk image is still mounted'
}

# Picture the View menu and what each of its commands does in a wide window, behind Settings, and in a narrow window.
# Like the other pictures these are evidence for a person, so a missing Accessibility permission only warns.
picture_view_menu() {
  local target=$1 base=${2%.png} settings='click menu item "Settings…" of menu 1 of menu bar item 2 of menu bar 1'
  # The alarm ends a request that waits for a permission prompt nobody answers.
  ui() { perl -e 'alarm 8; exec @ARGV' osascript -e "tell application \"System Events\" to tell (first process whose unix id is $target) to $1"; }
  view() { ui "click menu item \"$1\" of menu 1 of menu bar item \"View\" of menu bar 1" > /dev/null || true; }
  shot() { sleep 2; screencapture -x "$base-view-$1.png" || true; }
  if ! ui 'set frontmost to true'; then echo '::warning::smoke-macos-installer: the View menu could not be pictured'; return; fi
  # "Configure later" in the first-run dialog, on the 1024 by 768 screen of the build machine. The page does not answer
  # an Accessibility click, so this one is a mouse event.
  perl -e 'alarm 8; exec @ARGV' osascript -l JavaScript -e 'ObjC.import("CoreGraphics")
    for (const type of [$.kCGEventMouseMoved, $.kCGEventLeftMouseDown, $.kCGEventLeftMouseUp]) {
      $.CGEventPost($.kCGHIDEventTap, $.CGEventCreateMouseEvent($(), type, { x: 721, y: 515 }, $.kCGMouseButtonLeft))
      delay(0.1)
    }' > /dev/null || true
  shot 0-start
  ui 'get {name, enabled, value of attribute "AXMenuItemCmdChar", value of attribute "AXMenuItemCmdModifiers"} of menu items of menu 1 of menu bar item "View" of menu bar 1' || true
  ui 'click menu bar item "View" of menu bar 1' > /dev/null || true
  shot 1-menu
  ui 'key code 53' || true
  view 'Toggle Left Sidebar'; shot 2-left; view 'Toggle Left Sidebar'
  view 'Toggle Right Sidebar'; shot 3-right; view 'Toggle Right Sidebar'
  view 'Search Sessions'; shot 4-search
  ui "$settings" > /dev/null || true
  view 'Toggle Left Sidebar'; shot 5-settings-left
  view 'Search Sessions'; shot 6-settings-search
  ui "$settings" > /dev/null || true
  ui 'set size of window 1 to {700, 640}' || true
  shot 7-narrow
  view 'Toggle Left Sidebar'; shot 8-narrow-left; view 'Toggle Left Sidebar'
  view 'Search Sessions'; shot 9-narrow-search
}

# Require the Computer Use helper in the installed application, with an intact signature by the application's signer.
check_helper() {
  local app=$1 receipt helper signers
  receipt=$(find "$app/Contents/Resources" -path '*/dsh-cua-macos/native/bin/darwin-*/current.json' -print || true)
  [[ -f "$receipt" ]] || fail "expected exactly one Computer Use helper in the application, found: ${receipt:-none}"
  helper="$(dirname "$receipt")/$(plutil -extract bundle raw -o - "$receipt")/tBelt Code.app"
  [[ -x "$helper/Contents/MacOS/dsh-cua-native" ]] || fail "the Computer Use helper has no executable in $helper"
  codesign --verify --deep --strict "$helper" || fail 'the Computer Use helper has a broken code signature'
  signers() { codesign --display --verbose=2 "$1" 2>&1 | grep -E '^(Authority|TeamIdentifier|Signature=adhoc)' || true; }
  signers=$(signers "$helper")
  [[ "$signers" == "$(signers "$app")" ]] || fail "the Computer Use helper has another signer than the application: $signers"
  echo "smoke-macos-installer: Computer Use helper installed, signature valid and by the application's signer: ${signers//$'\n'/, }"
  [[ "${SMOKE_HELPER:-}" == 1 ]] || return 0
  # Starting it needs the desktop session of the build machine, so a failure is reported without rejecting the image.
  python3 "$(dirname "${BASH_SOURCE[0]}")/../../../scripts/cua-helper/smoke.py" "$helper/Contents/MacOS/dsh-cua-native" \
    || echo '::warning::smoke-macos-installer: the installed Computer Use helper did not pass its start check'
}

# Sets "work" and "pid" outside its own scope: the exit trap reads them after the function has returned.
check_image() {
  local image=$1 app part status deadline journal
  work=$(mktemp -d "${TMPDIR:-/tmp}/installer-check.XXXXXX")
  mkdir "$work/mount" "$work/Applications" "$work/home" "$work/journal"
  pid=
  # shellcheck disable=SC2329  # called by the trap
  cleanup() {
    # Helper processes outlive a killed main process and keep writing to the folder, so removal waits for them.
    for _ in {1..40}; do
      pkill -KILL -f "$(basename "$work")" || break
      sleep 0.25
    done
    [[ -z "$pid" ]] || wait "$pid" 2>/dev/null || true
    hdiutil detach -quiet -force "$work/mount" 2>/dev/null || true
    rm -rf "$work"
  }
  trap cleanup EXIT

  hdiutil attach -quiet -readonly -nobrowse -noautoopen -mountpoint "$work/mount" "$image" || fail "cannot mount $image"
  app=$(find "$work/mount" -maxdepth 1 -name '*.app' -print)
  [[ -d "$app" ]] || fail "expected exactly one application in $image, found: ${app:-none}"
  for part in .DS_Store .background.tiff .VolumeIcon.icns; do
    [[ -f "$work/mount/$part" ]] || fail "the image has no $part, so its window opens without the designed layout"
  done
  [[ "$(readlink "$work/mount/Applications")" == /Applications ]] || fail 'the image has no link to the Applications folder'
  ditto "$app" "$work/Applications/$(basename "$app")"
  hdiutil detach -quiet "$work/mount" || hdiutil detach -quiet -force "$work/mount"
  [[ -z "${SMOKE_SCREENSHOT:-}" ]] || picture_window "$image" "${SMOKE_SCREENSHOT%.png}-disk.png"
  app="$work/Applications/$(basename "$app")"
  codesign --verify --deep --strict "$app" || fail 'the copied application has a broken code signature'
  check_helper "$app"

  local executable
  executable="$app/Contents/MacOS/$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")"
  env -u CI -u GITHUB_TOKEN DSH_HOME="$work/home" DSH_DESKTOP_UPDATE_JOURNAL_DIR="$work/journal" \
    HTTP_PROXY=http://127.0.0.1:9 HTTPS_PROXY=http://127.0.0.1:9 NO_PROXY=127.0.0.1,localhost \
    "$executable" > "$work/app.log" 2>&1 &
  pid=$!

  deadline=$((SECONDS + ${SMOKE_TIMEOUT:-180}))
  while true; do
    journal=$(cat "$work"/journal/*.jsonl 2>/dev/null || true)
    if [[ "$journal" == *'"event":"workspace-ready"'* ]]; then break; fi
    if [[ "$journal" == *'"event":"workspace-failed"'* ]]; then status='the application reported that the workspace failed to open'
    elif ! kill -0 "$pid" 2>/dev/null; then status='the application exited before its workspace opened'
    elif ((SECONDS >= deadline)); then status="the workspace did not open in ${SMOKE_TIMEOUT:-180} seconds"
    else sleep 1; continue
    fi
    printf '%s\n' '--- journal ---' "$journal" '--- output ---' >&2
    tail -n 60 "$work/app.log" >&2
    fail "$status"
  done
  sleep 5
  kill -0 "$pid" 2>/dev/null || { tail -n 60 "$work/app.log" >&2; fail 'the application closed right after opening'; }
  # The picture is for people to look at; the journal above decides whether the application opened.
  if [[ -n "${SMOKE_SCREENSHOT:-}" ]]; then
    screencapture -x "$SMOKE_SCREENSHOT" || echo '::warning::smoke-macos-installer: the screen could not be captured'
    picture_view_menu "$pid" "$SMOKE_SCREENSHOT"
  fi
  echo "smoke-macos-installer: $(basename "$image") mounts, installs and opens; version $(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist"), workspace ready."
}

# Write the property list of a stand-in bundle.
stand_in_info() {
  printf '%s\n' '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>' \
    "<key>CFBundleExecutable</key><string>$2</string><key>CFBundleIdentifier</key><string>test.$2</string>" \
    '<key>CFBundleShortVersionString</key><string>1.0.0</string></dict></plist>' > "$1/Contents/Info.plist"
}

# Build a disk image holding a stand-in application whose executable is the given shell body.
stand_in() {
  local folder=$1 name=$2 body=$3 app bin helper
  app="$folder/$name/Stand In.app"
  mkdir -p "$app/Contents/MacOS"
  printf '#!/bin/bash\n%s\n' "$body" > "$app/Contents/MacOS/stand-in"
  chmod +x "$app/Contents/MacOS/stand-in"
  stand_in_info "$app" stand-in
  if [[ "$name" != no-helper ]]; then
    bin="$app/Contents/Resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64"
    helper="$bin/generation/tBelt Code.app"
    mkdir -p "$helper/Contents/MacOS"
    cp /usr/bin/true "$helper/Contents/MacOS/dsh-cua-native"
    stand_in_info "$helper" dsh-cua-native
    codesign --force --sign - "$helper"
    [[ "$name" != altered-helper ]] || echo >> "$helper/Contents/Info.plist"
    echo '{"bundle":"generation"}' > "$bin/current.json"
  fi
  codesign --force --sign - "$app"
  touch "$folder/$name/.DS_Store" "$folder/$name/.background.tiff"
  [[ "$name" == plain-window ]] || touch "$folder/$name/.VolumeIcon.icns"
  ln -s /Applications "$folder/$name/Applications"
  hdiutil create -quiet -srcfolder "$folder/$name" -volname "$name" "$folder/$name.dmg"
}

# Print the command with which a stand-in records one action of the application's journal.
record() { echo "echo '{\"event\":\"$1\"}' > \"\$DSH_DESKTOP_UPDATE_JOURNAL_DIR/a.jsonl\""; }

self_test() {
  local folder failed=0 name reason output
  folder=$(mktemp -d "${TMPDIR:-/tmp}/installer-self-test.XXXXXX")
  # A helper process that writes to the application's data directory for a minute, also after the main process ends.
  # shellcheck disable=SC2016  # expanded by the stand-in
  local helper='(while ((SECONDS < 60)); do : > "$DSH_HOME/$RANDOM"; done)'
  stand_in "$folder" opens "$(record workspace-ready); sleep 60"
  stand_in "$folder" opens-with-helper "$helper & $(record workspace-ready); sleep 60"
  stand_in "$folder" plain-window "$(record workspace-ready); sleep 60"
  stand_in "$folder" no-helper "$(record workspace-ready); sleep 60"
  stand_in "$folder" altered-helper "$(record workspace-ready); sleep 60"
  stand_in "$folder" reports-failure "$(record workspace-failed); sleep 60"
  stand_in "$folder" exits 'exit 0'
  stand_in "$folder" closes "$(record workspace-ready); sleep 3"
  stand_in "$folder" silent 'sleep 60'
  for name in opens opens-with-helper; do
    (SMOKE_TIMEOUT=20 check_image "$folder/$name.dmg") || { echo "smoke-macos-installer: rejected the $name stand-in" >&2; failed=1; }
  done
  while IFS='|' read -r name reason; do
    if output=$(SMOKE_TIMEOUT=8 check_image "$folder/$name.dmg" 2>&1); then
      echo "smoke-macos-installer: accepted the $name stand-in" >&2; failed=1
    elif [[ "$output" != *"$reason"* ]]; then
      echo "smoke-macos-installer: rejected the $name stand-in for another reason: $output" >&2; failed=1
    fi
  done <<'REASONS'
plain-window|has no .VolumeIcon.icns
no-helper|expected exactly one Computer Use helper
altered-helper|the Computer Use helper has a broken code signature
reports-failure|the workspace failed to open
exits|exited before its workspace opened
closes|closed right after opening
silent|did not open in 8 seconds
REASONS
  rm -rf "$folder"
  ((failed == 0)) || exit 1
  echo 'smoke-macos-installer: self-test passed'
}

case "${1:-}" in
  --self-test) self_test ;;
  '') fail 'usage: smoke-macos-installer.sh <image.dmg> | --self-test' ;;
  *) check_image "$1" ;;
esac
