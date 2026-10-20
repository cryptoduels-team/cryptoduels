#!/usr/bin/env bash
# Skills-layer gate — sourceable library (installed by simple-git-hooks).
#
# Exports the conditional pre-push gate that runs the skills-layer validator,
# tests, linter and rule-evaluator only when the push touches a skills-layer
# path.  Mirrors the path filter of .github/workflows/skills.yml so local and
# CI agree on when the gate fires.
#
# Public API:
#   SKILLS_LAYER_PATTERNS  — bash array of glob patterns (CI parity).
#   skills_paths_touched   — read newline-separated paths → exit 0 if any
#                            matches a pattern, 1 otherwise.
#   push_touches_skills_layer — read pre-push stdin → exit 0 when the pushed
#                            ref changes a skills-layer path.
#   skills_layer_gate      — run the four validator steps against the
#                            pushed ref (or origin/main for new branches).

SKILLS_LAYER_PATTERNS=(
  '.pi/skills/'
  'scripts/skills/'
  'skills/'
  'AGENTS.md'
  'package.json'
  'pnpm-lock.yaml'
  'biome.json'
  '.github/workflows/skills.yml'
)

# skills_paths_touched — decide whether any newline-separated file path
# matches a skills-layer glob pattern.
#
# Input:  newline-separated paths on stdin (one path per line).
# Output: exit 0 when at least one path matches; exit 1 otherwise.
# Pure function — no git, no I/O beyond stdin.
skills_paths_touched() {
  local path pattern
  while IFS= read -r path; do
    [ -z "$path" ] && continue
    for pattern in "${SKILLS_LAYER_PATTERNS[@]}"; do
      # shellcheck disable=SC2254
      case "$path" in
        ${pattern}*)
          return 0
          ;;
      esac
    done
  done
  return 1
}

# push_touches_skills_layer — read the pre-push stdin protocol and return 0
# when any pushed ref changes a skills-layer path.
#
# Pre-push stdin format:
#   <local ref> SP <local sha> SP <remote ref> SP <remote sha> LF
#
# Deletions (local sha = all-zeros) are skipped — removing a remote ref does
# not push a tree that could break the skills layer.
#
# New branches (remote sha = all-zeros) are diffed against origin/main; if
# that ref is unresolvable the gate returns 0 (run the gate — it is cheap
# and fail-safe).
#
# Otherwise the gate diffs <remote-sha>..<local-sha>.
push_touches_skills_layer() {
  local line local_ref local_sha remote_ref remote_sha
  local has_data=0

  # `read` returns 1 at EOF without a trailing newline even though it assigned
  # the fields. The hook feeds this function from `$(cat)`, and command
  # substitution strips the trailing newline, so without the `|| [ -n ... ]`
  # guard the single ref line of a normal push would be discarded and the gate
  # would never run. Regression-tested in hooks.test.mjs.
  while IFS=' ' read -r local_ref local_sha remote_ref remote_sha || [ -n "$local_ref" ]; do
    has_data=1
    [ -z "$local_sha" ] && continue

    # Deletion of a remote ref — no new tree to validate.
    if [ "$local_sha" = "0000000000000000000000000000000000000000" ]; then
      continue
    fi

    # New branch (remote sha = all-zeros).
    if [ "$remote_sha" = "0000000000000000000000000000000000000000" ]; then
      local baseline
      baseline=$(git rev-parse --verify --quiet origin/main 2>/dev/null || true)
      if [ -n "$baseline" ]; then
        local _diff_out
        _diff_out=$(git diff --name-only "$baseline" "$local_sha" 2>/dev/null)
        if [ -n "$_diff_out" ] && printf '%s\n' "$_diff_out" | skills_paths_touched; then
          return 0
        fi
      else
        # origin/main not resolvable — run the gate (cheap, fail-safe).
        return 0
      fi
      continue
    fi

    # Update / fast-forward: diff remote sha → local sha.
    local _diff_out
    _diff_out=$(git diff --name-only "$remote_sha".."$local_sha" 2>/dev/null) \
      || return 0  # bad sha / diff failure — run the gate (fail-safe).
    if [ -n "$_diff_out" ] && printf '%s\n' "$_diff_out" | skills_paths_touched; then
      return 0
    fi
  done

  # No stdin data means no push at all (e.g. detached HEAD push with
  # zero ref lines).  Treat as not touching.
  [ "$has_data" -eq 1 ] || return 1

  return 1
}

# skills_layer_gate — run the four skills-layer validator steps.
#
# Stops at the first failure.  Uses the baseline ref (remote sha or
# origin/main for new branches) for the check-rules:gate step.
#
# Fail policy:
#   - Each validator step that actually fails → BLOCK (return 1).
#   - pnpm not on PATH → WARNING and return 0 (fail-open — matches the
#     hook's existing pnpm-absent policy).
#   - The gate itself crashes (unexpected error) → WARNING and return 1
#     (fail-closed on unexpected error).
#
# Arguments:
#   $1 — baseline ref (remote sha, or origin/main for a new branch).
#        Defaults to "HEAD" when no argument is provided.
skills_layer_gate() {
  local baseline="${1:-HEAD}"

  if ! command -v pnpm &>/dev/null; then
    echo "WARNING: pnpm not found on PATH — skipping skills-layer gate." >&2
    return 0
  fi

  # Step 1: Validate the skills layer (schema, frontmatter, index).
  echo "Running skills-layer validation…"
  if ! pnpm run validate:skills 2>&1; then
    echo "Skills-layer validation failed. Fix SKILL.md frontmatter, references/rules.yaml" >&2
    echo "  or the group index before pushing." >&2
    return 1
  fi
  echo "Skills-layer validation passed."

  # Step 2: Skills-layer tests.
  echo "Running skills-layer tests…"
  if ! pnpm run test:skills 2>&1; then
    echo "Skills-layer tests failed. Fix test failures before pushing." >&2
    return 1
  fi
  echo "Skills-layer tests passed."

  # Step 3: Lint the skills tooling.
  echo "Running biome check on scripts/skills and skills…"
  if ! pnpm exec biome check scripts/skills skills 2>&1; then
    echo "Biome check failed on scripts/skills or skills/. Fix formatting/linting." >&2
    return 1
  fi
  echo "Biome check passed."

  # Step 4: Check that retargeted rules still match their targets.
  echo "Running rules gate (check-rules:gate vs $baseline)…"
  if ! node scripts/skills/check-rules.mjs --baseline-from-ref "$baseline" --require-baseline 2>&1; then
    echo "Rules gate failed: a retargeted rule does not match any file in $baseline." >&2
    echo "  Fix the rule target, or retarget it to a path that exists." >&2
    return 1
  fi
  echo "Rules gate passed."

  return 0
}