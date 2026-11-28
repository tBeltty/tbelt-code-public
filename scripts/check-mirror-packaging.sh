#!/usr/bin/env bash
# Package the Linux desktop app from a simulated copy of the public mirror.
#
# The public mirror lacks docs/, website/, agent files and some scripts, and
# the Linux build runs there on a clean Ubuntu machine. This builds the same
# snapshot tree that scripts/publish-public-mirror.sh would publish, installs
# its locked dependencies and runs the Linux package step (including the
# runtime payload smoke), so a mirror-only failure shows up before publishing.
# It runs no quality gate and pushes nothing.
#
# Usage: scripts/check-mirror-packaging.sh [work-directory]
# The work directory defaults to a new temporary directory, removed on success.
set -euo pipefail

# shellcheck source=scripts/public-mirror-policy.sh
source "$(dirname "${BASH_SOURCE[0]}")/public-mirror-policy.sh"

root=$(git rev-parse --show-toplevel)
cd "$root"
[[ "$(uname -s)-$(uname -m)" == Linux-x86_64 ]] || { echo 'check-mirror-packaging: needs Linux x64; skipping'; exit 0; }

work=${1:-$(mktemp -d)}
mkdir -p "$work"
index=$(mktemp)
trap 'rm -f "$index"' EXIT
GIT_INDEX_FILE=$index git read-tree HEAD
GIT_INDEX_FILE=$index git rm -r -q --cached --ignore-unmatch -- "${EXCLUDE[@]}"
GIT_INDEX_FILE=$index git reset -q HEAD -- "${KEEP[@]}"
tree=$(GIT_INDEX_FILE=$index git write-tree)
tree=$(node scripts/mirror-links.mjs "$tree")
tree=$(node scripts/mirror-scrub.mjs "$tree")

rm -rf "$work/mirror"
mkdir -p "$work/mirror"
git archive "$tree" | tar -x -C "$work/mirror"
cd "$work/mirror"
# The packaging scripts read the commit id, as in the mirror's own checkout.
git init -q
git add -A
git -c user.name=check -c user.email=check@example.invalid commit -q -m check

pnpm install --frozen-lockfile
printf 'Release notes\n' > "$work/notes.md"
cat > apps/desktop/.env.linux <<ENV
DSH_DESKTOP_AUTO_UPDATE_ENV=production
DSH_DESKTOP_RELEASE_NAME=0.0.0-check
DSH_DESKTOP_RELEASE_NOTES_FILE=$work/notes.md
DSH_DESKTOP_APP_ID=com.example.check
DOWNLOAD_PROD_ORIGIN=https://example.invalid
DOWNLOAD_PROD_COS_BUCKET=check
ENV
product=$(node -p "require('./apps/desktop/package.json').version")
pnpm --filter @deepseek-ai/dsh-desktop run package:linux:x64:dir -- --build-version "$product.20000101.1"
echo 'check-mirror-packaging: Linux packaging passed from the simulated mirror tree'
rm -rf "$work"
