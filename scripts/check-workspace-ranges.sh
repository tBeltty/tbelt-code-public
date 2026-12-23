#!/usr/bin/env bash
# Fail when a workspace package declares a DSH dependency with any range other
# than `workspace:*`. A `workspace:^` packs to `^<version>`, and the desktop
# packaging check requires the exact release version. Needs no dependency
# install. It also requires matching exact app-builder-lib and electron-builder
# versions in apps/desktop.
#
# Usage: scripts/check-workspace-ranges.sh [--fix]
# --fix rewrites `workspace:^` and `workspace:~` DSH dependencies to
# `workspace:*` (the upstream sync runs it); run `pnpm install
# --lockfile-only` afterwards to refresh pnpm-lock.yaml.
set -euo pipefail

cd "$(dirname "$0")/.."

dep='"@deepseek-ai/dsh(-[^"]+)?": "workspace:[~^]"'
files=$(git ls-files 'packages/**/package.json' 'apps/**/package.json')

if [[ "${1:-}" == --fix ]]; then
  # perl, not sed -i -E: BSD sed reads -E as the backup suffix.
  printf '%s\n' "$files" | xargs perl -pi -e 's#("\@deepseek-ai/dsh(-[^"]+)?": "workspace:)[~^]"#${1}*"#'
  exit 0
fi

bad=$(printf '%s\n' "$files" | xargs grep -nE "$dep" || true)
if [[ -n "$bad" ]]; then
  printf '%s\n' "$bad" >&2
  echo 'check-workspace-ranges: DSH dependencies must use "workspace:*" (fix: scripts/check-workspace-ranges.sh --fix)' >&2
  exit 1
fi

# The Windows installer patch loads app-builder-lib from apps/desktop; a range
# on electron-builder can resolve a second copy that the patch never touches.
pkg=apps/desktop/package.json
abl=$(sed -nE 's#.*"app-builder-lib": "([^"]+)".*#\1#p' "$pkg")
eb=$(sed -nE 's#.*"electron-builder": "([^"]+)".*#\1#p' "$pkg")
if [[ ! "$abl" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || "$abl" != "$eb" ]]; then
  echo "check-workspace-ranges: $pkg must pin app-builder-lib ($abl) and electron-builder ($eb) to the same exact version" >&2
  exit 1
fi

# The dsh release family shares one version; a package added after the last
# bump keeps its old one and fails `release:pack` on every desktop target.
root_version=$(sed -nE '0,/"version": "([^"]+)"/s//\1/p' package.json)
family=$(git ls-files ':(glob)packages/*/*/package.json' ':(glob)apps/*/package.json')
skewed=$(printf '%s\n' "$family" | while read -r f; do
  v=$(sed -nE '0,/"version": "([^"]+)"/s//\1/p' "$f")
  [[ -z "$v" || "$v" == "$root_version" ]] || echo "$f: $v"
done)
if [[ -n "$skewed" ]]; then
  printf '%s\n' "$skewed" >&2
  echo "check-workspace-ranges: every package must use the root version $root_version" >&2
  exit 1
fi
