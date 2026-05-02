#!/usr/bin/env bash
# Remind to use /enforce-skills before editing source code.
# Event: PreToolUse(Edit|Write) | if: Edit(**/*.{ts,tsx,sol})

HOOK_NAME="$(basename "$0")"
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
HOOK_LOG="$HOOK_DIR/hook-errors.log"
# shellcheck source=lib/emit.sh
source "$HOOK_DIR/lib/emit.sh"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

INPUT=$(cat)

# Parse file_path — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
else
  FILE=$(echo "$INPUT" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

[[ -z "$FILE" || "$FILE" == "null" ]] && exit 0

# Only trigger for source code files
if ! echo "$FILE" | grep -qE '\.(ts|tsx|sol)$'; then exit 0; fi

# Skip test files and generated code
if echo "$FILE" | grep -qE '(\.test\.|\.spec\.|__tests__|generated|node_modules)'; then exit 0; fi

# Skip hooks and skills themselves
if echo "$FILE" | grep -qE '(\.claude/hooks|\.claude/skills)'; then exit 0; fi

# Session marker — only remind once per Claude Code session
# Walk up the process tree to find a stable ancestor PID
# (PPID changes in subshells/command substitutions)
_pid=$$
while true; do
  _parent=$(cat /proc/$_pid/stat 2>/dev/null | cut -d' ' -f4 || echo "1")
  if [ "$_parent" = "1" ] || [ "$_parent" = "0" ] || [ -z "$_parent" ]; then break; fi
  _pid=$_parent
done
MARKER="/tmp/claude-enforce-skills-${_pid}"
if [ -f "$MARKER" ]; then exit 0; fi

# Create marker so we don't remind again
touch "$MARKER"

hook_emit_warning "[REMIND] Editing source code without /enforce-skills. Consider running /enforce-skills <task> to load relevant skills before implementing."
