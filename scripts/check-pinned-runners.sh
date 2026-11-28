#!/usr/bin/env bash
# Fail when a workflow runs on a floating runner image (`*-latest`).
#
# GitHub moves `ubuntu-latest` to a new Ubuntu release without notice. The
# Linux desktop build segfaulted in the sharp image check after that move
# (Electron leaks the system glib into sharp's libvips), so every runner image
# is pinned and changed by hand. Needs no dependency install.
#
# Usage: scripts/check-pinned-runners.sh
set -euo pipefail

cd "$(dirname "$0")/.."

bad=$(grep -nE "[a-z]+-latest" .github/workflows/*.yml | grep -E "runs-on|'[a-z]+-latest'" || true)
if [[ -n "$bad" ]]; then
  printf '%s\n' "$bad" >&2
  echo 'check-pinned-runners: pin runner images to a version (for example ubuntu-24.04), never *-latest' >&2
  exit 1
fi
