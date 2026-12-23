#!/usr/bin/env bash
# Fail when an instruction, skill, Git hook or template requires typecheck,
# tests or a build on the contributor's machine. Those run only in Actions, and
# an Actions run is the evidence for a change. Needs no dependency install, so
# the light CI job and the pre-push hook run it.
#
# Rules:
#   1. lefthook.yml runs no package script, compiler, test runner or bundler.
#   2. The pull request template asks for the Actions run.
#   3. AGENTS.md keeps its "Evidence comes from Actions" section.
#   4. No instruction names the retired local-check rule or skill.
#   5. No instruction pairs "before pushing" (or committing, opening a pull
#      request, claiming completion) with a heavy command on the same line or,
#      when that line introduces a list or code block, in the lines after it.
#   6. No skill spells the command of a check aggregate; it names the gate.
#
# lefthook.yml and the template must exist. A checkout may omit the rest.
#
# Usage: scripts/check-no-local-ci.sh [--self-test]
# shellcheck disable=SC2016  # backticks in the fixtures are Markdown, not expansions
set -euo pipefail

self=$(cd "$(dirname "$0")" && pwd)/$(basename "$0")
template=.github/pull_request_template.md

# Print rule 1 violations of a Lefthook file.
hook_violations() {
  awk '
    /^[[:space:]]*#/ { next }
    tolower($0) ~ /(^|[^a-z0-9_-])(pnpm|npm|npx|yarn|corepack)([[:space:]]|$)|typecheck|typescript-compiler|(^|[^a-z])tsc([^a-z]|$)|tsdown|vitest|playwright|run-gates/ {
      print FILENAME ":" FNR ": a Git hook runs a package script, compiler or test: " $0
    }
  ' "$1"
}

# Print rule 4 and 5 violations of the given Markdown files.
prose_violations() {
  awk '
    FNR == 1 { window = 0 }
    {
      line = tolower($0)
      if (line ~ /dsh-pre-push-checks|relevant (local checks|checks locally)|relevant-checks-locally|local check ladder/) {
        print FILENAME ":" FNR ": names the retired local-check rule: " substr($0, 1, 160)
        next
      }
      timed = line ~ /(before|prior to) (you )?(a |an |the |any |every |each |your )?(ordinary |local )?(push|commit|pull request|pr([^a-z]|$)|opening|marking|claiming|handing|publishing|publication|handoff|completion)/
      heavy = line ~ /typecheck|(^|[^a-z-])tsc([^a-z]|$)|vitest|pnpm (run )?(test|build|lint|doc-sync|hygiene|check)|build:(check|artifacts)|(run|pass|execute) (the |all |your )?(relevant |focused |local |full |unit )*(tests?|builds?|gates?|test suite|suite|checks)([^a-z]|$)/
      if (heavy && (timed || window > 0)) {
        print FILENAME ":" FNR ": requires a local check before publishing: " substr($0, 1, 160)
        next
      }
      if (timed && line ~ /:[[:space:]]*$/) window = 8
      else if (line ~ /^#/) window = 0
      else if (window > 0) window--
    }
  ' "$@"
}

# Print rule 6 violations of the given skill files.
skill_violations() {
  awk '
    tolower($0) ~ /pnpm (run |exec )?(typecheck|tsc|vitest|test|lint|doc-sync|hygiene|check:(all|ci|pre-push)|build:check)/ {
      print FILENAME ":" FNR ": a skill spells a check command; name the gate and link the Actions run: " substr($0, 1, 160)
    }
  ' "$@"
}

check() {
  local file required out='' instructions=() skills=()
  for required in lefthook.yml "$template"; do
    if [[ ! -f "$required" ]]; then
      echo "$required is missing, so its rule cannot be checked" >&2
      return 1
    fi
  done
  while IFS= read -r -d '' file; do
    [[ -f "$file" && ! -L "$file" ]] || continue
    instructions+=("$file")
    [[ "$file" != .agents/skills/* ]] || skills+=("$file")
  done < <(git ls-files -z -- 'AGENTS.md' '*/AGENTS.md' '.agents/skills/*.md' "$template" \
    'CONTRIBUTING.md' 'docs/development.md' 'docs/testing.md' 'docs/changelog-standard.md' \
    'docs/cookbook/*.md' 'vendor/README.md' ':(exclude)snapshots/*/workspace/*' ':(exclude)docs/decisions/archived/*')

  out+=$(hook_violations lefthook.yml)
  if ! grep -q 'Actions run: ' "$template"; then
    out+=$'\n'"$template: the Testing section must ask for the Actions run"
  fi
  if [[ -f AGENTS.md ]] && ! grep -qx '### Evidence comes from Actions' AGENTS.md; then
    out+=$'\n''AGENTS.md: the section "Evidence comes from Actions" is missing'
  fi
  out+=$'\n'$(prose_violations "${instructions[@]}")
  if (( ${#skills[@]} > 0 )); then out+=$'\n'$(skill_violations "${skills[@]}"); fi

  out=$(sed '/^$/d' <<<"$out")
  if [[ -n "$out" ]]; then
    echo "$out" >&2
    return 1
  fi
  echo "check-no-local-ci: no rule requires local CI (${#instructions[@]} instruction files, ${#skills[@]} of them skills)"
}

# Each case changes one file of a valid fixture; the check must then fail and name that file.
self_test() {
  local tmp failed=0
  tmp=$(mktemp -d)
  # shellcheck disable=SC2064  # expand now: tmp is local to this function
  trap "rm -rf '$tmp'" EXIT
  cd "$tmp"
  git init -q .
  mkdir -p .github .agents/skills/sample docs/cookbook scripts
  cp "$self" scripts/check-no-local-ci.sh
  reset_fixture() {
    printf 'pre-push:\n  jobs:\n    - name: changelog style\n      glob: "{pnpm-lock.yaml,a.ts}"\n      run: scripts/release-notes.sh lint\n' > lefthook.yml
    printf '## Testing\n\n- Actions run: <!-- link -->\n' > "$template"
    printf '### Evidence comes from Actions\n\nNever run tests, typecheck, or builds on this machine.\n' > AGENTS.md
    printf 'Check whitespace before pushing. The `doc-sync` gate runs in Actions.\n' > .agents/skills/sample/SKILL.md
    printf 'Review the diff before committing.\n' > docs/cookbook/sample.md
    git add -A
  }
  expect_failure() {
    local label=$1 file=$2 output
    git add -A
    if output=$(bash scripts/check-no-local-ci.sh 2>&1) || [[ "$output" != *"$file"* ]]; then
      echo "self-test: not rejected: $label" >&2
      failed=1
    fi
    reset_fixture
  }
  reset_fixture
  bash scripts/check-no-local-ci.sh >/dev/null || { echo 'self-test: the valid fixture was rejected' >&2; failed=1; }

  printf '    - name: types\n      run: pnpm run typecheck\n' >> lefthook.yml
  expect_failure 'typecheck in the pre-push hook' lefthook.yml
  printf '    - run: node_modules/.bin/vitest run\n' >> lefthook.yml
  expect_failure 'tests in the pre-push hook' lefthook.yml
  rm lefthook.yml
  expect_failure 'a missing hook file' lefthook.yml
  printf '## Testing\n\n- The command or steps.\n' > "$template"
  expect_failure 'a template without the Actions run' "$template"
  printf '# Rules\n' > AGENTS.md
  expect_failure 'AGENTS.md without the rule' AGENTS.md
  printf 'Before pushing, run the relevant tests.\n' >> AGENTS.md
  expect_failure 'tests before pushing' AGENTS.md
  printf 'Develop freely; before claiming completion, run `build:check`.\n' >> AGENTS.md
  expect_failure 'a build before claiming completion' AGENTS.md
  printf 'Before committing a change, run:\n\n```sh\npnpm run build\n```\n' >> docs/cookbook/sample.md
  expect_failure 'a command block before committing' docs/cookbook/sample.md
  printf 'Follow dsh-pre-push-checks.\n' >> .agents/skills/sample/SKILL.md
  expect_failure 'the retired skill' .agents/skills/sample/SKILL.md
  printf 'Finish with `pnpm run doc-sync`.\n' >> .agents/skills/sample/SKILL.md
  expect_failure 'a check command in a skill' .agents/skills/sample/SKILL.md

  (( failed == 0 )) || return 1
  echo 'self-test passed'
}

if [[ "${1:-}" == --self-test ]]; then
  self_test
  exit
fi

cd "$(dirname "$0")/.."
check || { echo 'check-no-local-ci: tests, typecheck and builds run in Actions; no rule may require them locally' >&2; exit 1; }
