#!/usr/bin/env bash
# Slither static-analysis gate for CryptoDuels (native Linux runner).
#
# Usage: security-slither-wsl.sh <repo-root> [github-step-summary-path]
#
# Exit codes (fail closed — never trust the analyser's own status):
#   0  the analysis ran and reported no HIGH finding
#   1  the analysis ran and reported at least one HIGH finding
#   2  the analysis did not happen: no contracts dir, missing/unparseable
#      report, or a report without the detectors key
#
# WHY the verdict comes from the JSON report and not from Slither's exit code:
#   slither-analyzer 0.11.6 returns 0 even when a HIGH finding exists — a
#   reentrancy probe exits 0 with and without --fail-high — and it also returns
#   0 when it crashes outright on an unsupported interpreter (Python 3.14
#   raises UnboundLocalError in main_impl and still exits 0). A gate that
#   trusts that status reports green while analysing nothing.
#
# The interpreter of the venv that installs Slither must be Python <= 3.13.
# See docs/runbooks/wsl-setup.md.
#
# Note: this script is now called natively on ubuntu-latest (no WSL layer).
# Exit codes propagate directly. No wslpath conversion needed.

set -euo pipefail

if [ "$#" -lt 1 ] || [ -z "${1:-}" ]; then
  echo "usage: $(basename "$0") <repo-root-linux-path> [github-step-summary-path]" >&2
  exit 2
fi

repo_root="$1"
summary_path="${2:-}"
report="slither-results.json"
contracts_dir="$repo_root/contracts"

if [ ! -d "$contracts_dir" ]; then
  echo "FATAL: no contracts directory at $contracts_dir"
  echo "       analysis did not happen, so this gate fails closed."
  exit 2
fi

cd "$contracts_dir"

echo "=== Slither static analysis ==="
echo "Repo:      $repo_root"
echo "Toolchain: $(slither --version 2>&1 | tail -1)"
echo "Started:   $(date -u +%Y-%m-%dT%H:%M:%SZ)"
echo ""

rm -f "$report"

slither_status=0
# Force the Foundry framework. crytic-compile auto-detects both Foundry and
# Hardhat and prefers Foundry, but `forge` was never installed on the runner, so
# the 2026-10-25 cron run died with `FileNotFoundError: 'forge'` and analysed
# nothing while PRs skipped the job entirely.
#
# Hardhat was tried and does not work: Slither 0.11.6 (latest) ships
# crytic-compile's `process_hardhat_v3_filename`, which rewrites
# `project/contracts/...` -> `contracts/...` but has no rule for
# `project/test/...`. Hardhat 3 prefixes every source with the project name, so
# the sources under contracts/test/ keep the bogus `project/` prefix and
# crytic-compile raises `InvalidCompilation: Unknown file: project/test/...`.
# Reproduced locally on 2026-10-25; no newer slither exists to fix it.
#
# Foundry analyses the same sources without that prefix problem and produced a
# full run locally: 46 contracts, 100 detectors, report written.
slither . \
  --compile-force-framework foundry \
  --exclude-dependencies \
  --filter-paths "node_modules|test|foundry" \
  --fail-high \
  --json "$report" || slither_status=$?

echo ""
echo "Slither process exited with status $slither_status."
echo ""

# The verdict is decided by the Python block below, which prints the summary,
# appends it to the job summary when a path was given, and exits 0/1/2. A
# missing or broken python3 makes the block fail, and the captured status is
# non-zero, so the gate still fails closed.
verdict=0
# Pick an interpreter that actually runs here.
#
# On Linux/macOS CI runners a real python3 exists. On Windows the Microsoft
# Store ships a `python3.exe` alias under WindowsApps that opens the Store
# instead of executing anything — so a python3 living there counts as ABSENT,
# and uv is the reliable path on that platform.
is_real_python() {
  local bin="$1"
  command -v "$bin" >/dev/null 2>&1 || return 1
  case "$(command -v "$bin")" in
    *WindowsApps*) return 1 ;;
  esac
  return 0
}

if is_real_python python3; then
  PY_CMD=(python3)
elif is_real_python python; then
  PY_CMD=(python)
elif command -v uv >/dev/null 2>&1; then
  PY_CMD=(uv run python)
else
  echo "ERROR: no usable python interpreter (python3, python and uv all absent or hijacked)." >&2
  exit 2
fi

"${PY_CMD[@]}" - "$report" "$summary_path" << 'PYEOF' || verdict=$?
import json
import sys

report_path = sys.argv[1]
summary_path = sys.argv[2] if len(sys.argv) > 2 else ""

BLOCKING = 1
NO_ANALYSIS = 2


def emit(lines):
    text = "\n".join(lines)
    print(text)
    if summary_path:
        try:
            with open(summary_path, "a", encoding="utf-8") as handle:
                handle.write("\n" + text + "\n")
        except OSError as error:
            print("WARN: could not write %s (%s)" % (summary_path, error))


def fail_closed(reason, detail=""):
    lines = ["## Slither", "", "**Verdict: no analysis**", "", reason]
    if detail:
        lines += ["", "```", detail.strip()[:2000], "```"]
    lines += ["", "The gate fails closed: a run that produced no evidence is not a pass."]
    emit(lines)
    sys.exit(NO_ANALYSIS)


try:
    with open(report_path, encoding="utf-8") as handle:
        data = json.load(handle)
except FileNotFoundError:
    fail_closed("The JSON report was not written at %s." % report_path)
except (json.JSONDecodeError, ValueError) as error:
    fail_closed("The JSON report at %s is not valid JSON." % report_path, str(error))
except OSError as error:
    fail_closed("The JSON report at %s could not be read." % report_path, str(error))

results = data.get("results")
detectors = results.get("detectors") if isinstance(results, dict) else None

if not isinstance(detectors, list):
    # A run that analysed nothing yields {"success": true, "error": null,
    # "results": {}} — success is reported while no detectors key exists.
    fail_closed(
        "The report has no results.detectors list, so no analysis ran.",
        str(data.get("error") or data)[:2000],
    )

counts = {}
for detector in detectors:
    impact = str(detector.get("impact", "Unknown")).strip().capitalize()
    counts[impact] = counts.get(impact, 0) + 1

highs = [d for d in detectors if str(d.get("impact", "")).strip().lower() == "high"]

lines = ["## Slither", ""]
if highs:
    lines += [
        "**Verdict: blocked — %d HIGH finding(s)**" % len(highs),
        "",
    ]
else:
    lines += ["**Verdict: pass — no HIGH finding**", ""]

lines += [
    "| Impact | Count |",
    "| --- | --- |",
]
for impact in ("High", "Medium", "Low", "Informational"):
    lines.append("| %s | %d |" % (impact, counts.get(impact, 0)))
lines.append("| **Total** | **%d** |" % len(detectors))

if detectors:
    lines += ["", "Findings (up to 10):", "", "| Impact | Check | Location |", "| --- | --- | --- |"]
    for detector in detectors[:10]:
        location = "?"
        for element in detector.get("elements", []):
            mapping = element.get("source_mapping", {})
            if mapping.get("filename_relative"):
                location = mapping["filename_relative"]
                break
        lines.append(
            "| %s | %s | %s |"
            % (
                detector.get("impact", "?"),
                detector.get("check", "?"),
                location,
            )
        )

if highs:
    lines += ["", "**Blocking findings:**", ""]
    for detector in highs:
        lines.append("- `%s` (%s)" % (detector.get("check", "?"), detector.get("impact", "?")))

emit(lines)
sys.exit(BLOCKING if highs else 0)
PYEOF

exit "$verdict"
