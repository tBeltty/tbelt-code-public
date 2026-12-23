#!/usr/bin/env bash
# Install the macOS disk image the way a person does, and check that the app opens.
#
# Mounts the image read-only, copies the application to an empty folder, detaches the image, checks the copy's
# code signature, and starts the copied application with an empty data directory. It passes when the application
# records that its local server answered and its window loaded the workspace, and is still running afterwards.
# The application gets no account and no API key, and its proxy settings point at a closed port, so opening it
# cannot depend on an outside service. It does not cover Gatekeeper: a build machine's file has no download
# quarantine, so the approval a user gives an unsigned build in System Settings is not exercised.
#
# Usage: smoke-macos-installer.sh <image.dmg> | --self-test
# --self-test runs the same check on small stand-in applications: it must accept one that opens and one whose
# helper process outlives it, and reject one that reports a failure, one that exits, one that closes after
# opening, and one that never reports.
# Environment: SMOKE_TIMEOUT  seconds to wait for the workspace (default 180)
#              SMOKE_SCREENSHOT  file for a picture of the screen with the application open (default none)
set -euo pipefail

fail() { echo "smoke-macos-installer: $*" >&2; exit 1; }

# Sets "work" and "pid" outside its own scope: the exit trap reads them after the function has returned.
check_image() {
  local image=$1 app status deadline journal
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
  ditto "$app" "$work/Applications/$(basename "$app")"
  hdiutil detach -quiet "$work/mount" || hdiutil detach -quiet -force "$work/mount"
  app="$work/Applications/$(basename "$app")"
  codesign --verify --deep --strict "$app" || fail 'the copied application has a broken code signature'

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
  fi
  echo "smoke-macos-installer: $(basename "$image") mounts, installs and opens; version $(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist"), workspace ready."
}

# Build a disk image holding a stand-in application whose executable is the given shell body.
stand_in() {
  local folder=$1 name=$2 body=$3 app
  app="$folder/$name/Stand In.app"
  mkdir -p "$app/Contents/MacOS"
  printf '#!/bin/bash\n%s\n' "$body" > "$app/Contents/MacOS/stand-in"
  chmod +x "$app/Contents/MacOS/stand-in"
  printf '%s\n' '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>' \
    '<key>CFBundleExecutable</key><string>stand-in</string><key>CFBundleIdentifier</key><string>test.stand-in</string>' \
    '<key>CFBundleShortVersionString</key><string>1.0.0</string></dict></plist>' > "$app/Contents/Info.plist"
  codesign --force --sign - "$app"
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
