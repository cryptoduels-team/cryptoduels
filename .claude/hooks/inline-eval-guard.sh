#!/usr/bin/env bash
# inline-eval-guard.sh — Block destructive code in inline eval invocations
#
# Why this exists: the broad permissions `Bash(node:*)`, `Bash(sh)`,
# `Bash(curl:*)` and similar in settings.local.json allow the agent to
# invoke interpreters with arbitrary code, bypassing the git/gh hook
# entirely. Example bypass that would NOT trigger any git/gh rule:
#
#   node -e "require('fs').rmSync('Z:/DEV/cryptoduels',{recursive:true,force:true})"
#
# This hook inspects inline-eval invocations (node -e, sh -c, bash -c,
# python -c, perl -e, ruby -e) and blocks them if the embedded code
# contains destructive patterns. Non-eval forms of those interpreters
# (running a script file) are NOT inspected here — those are inspected by
# the file-write/exec lifecycle of the script itself.
#
# Fail-closed: if jq or other tooling fails, block by default. Override
# with CLAUDE_HOOK_BYPASS=1.

HOOK_NAME="$(basename "$0")"
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
HOOK_LOG="$HOOK_DIR/hook-errors.log"
# shellcheck source=lib/emit.sh
source "$HOOK_DIR/lib/emit.sh"

trap '
  ERR_LINE=$LINENO
  ERR_CMD="$BASH_COMMAND"
  ERR_MSG="[$(date +%Y-%m-%d %H:%M:%S)] $HOOK_NAME:$ERR_LINE crashed — $ERR_CMD"
  echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null
  if [ "${CLAUDE_HOOK_BYPASS:-0}" = "1" ]; then
    hook_emit_warning "[HOOK BYPASS] $HOOK_NAME failed at line $ERR_LINE but CLAUDE_HOOK_BYPASS=1 — allowing command."
    exit 0
  fi
  hook_emit_deny "FAIL-CLOSED: $HOOK_NAME crashed at line $ERR_LINE. Command blocked. Set CLAUDE_HOOK_BYPASS=1 to override."
  exit 0
' ERR
set -eE

INPUT=$(cat)

# Parse tool name
if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi
[ "$TOOL" != "Bash" ] && exit 0

# Parse command
if command -v jq &>/dev/null; then
  CMD=$(echo "$INPUT" | jq -r '.tool_input.command // empty' 2>/dev/null)
else
  CMD=$(echo "$INPUT" | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi
[ -z "$CMD" ] && exit 0

# Only inspect inline-eval invocations. `node -e <code>`, `sh -c <code>`,
# `bash -c <code>`, `python[3] -c <code>`, `perl -e <code>`, `ruby -e <code>`.
# The match anchors at start-of-command OR after && / ; / | to catch chained
# invocations like `cd foo && node -e "..."`.
if ! echo "$CMD" | grep -qE '(^|[;&|]\s*)(node|nodejs|sh|bash|dash|zsh|python|python3|perl|ruby)\s+-[ce][^a-zA-Z]'; then
  exit 0
fi

# Destructive patterns inside the eval argument. Each pattern is matched
# against the FULL command (cheaper than extracting the eval-arg string
# precisely — false positives are acceptable here because every match is
# either destructive or trivially rewritable to a safe form).
#
# When extending: prefer specific patterns over broad ones. A pattern that
# blocks legitimate uses too often will be silenced via CLAUDE_HOOK_BYPASS,
# which defeats the purpose.
DESTRUCTIVE_PATTERNS=(
  # Node.js fs destructive
  'rmSync'
  'rmdirSync'
  'unlinkSync'
  'renameSync'
  'writeFileSync.*\.env'
  # Shell rm
  'rm\s+-[rRfF]+'
  # Python destructive
  'shutil\.rmtree'
  'os\.remove'
  'os\.unlink'
  'pathlib.*\.unlink'
  # Subprocess / child_process — broad, but executing arbitrary commands
  # inside an eval defeats every other hook we have
  'child_process'
  'execSync'
  'spawnSync'
  'subprocess'
  'os\.system'
  'os\.popen'
  # Perl/Ruby destructive
  'File::Path.*rmtree'
  'FileUtils\.rm_(rf?|r)\b'
  # Nested eval — usually a code-smell, almost always unnecessary
  'eval\s*\('
  'Function\s*\('
)

for pattern in "${DESTRUCTIVE_PATTERNS[@]}"; do
  if echo "$CMD" | grep -qE "$pattern"; then
    hook_emit_deny "BLOCKED: inline-eval invocation contains destructive pattern '$pattern'. Inline interpreters (node -e / sh -c / python -c / etc.) bypass git+gh hooks. Use a dedicated script file under .claude/scripts/ or apps/worker/scripts/ so it gets the normal file-write review. To override for one run: set CLAUDE_HOOK_BYPASS=1."
    exit 0
  fi
done

exit 0
