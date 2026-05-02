#!/usr/bin/env bash
# emit.sh — Canonical Claude Code hook output helpers
# Source from any hook BEFORE `set -eE`:
#   source "$(dirname "${BASH_SOURCE[0]}")/lib/emit.sh"
#
# Schema reference: https://code.claude.com/docs/en/hooks
#
# Why this exists:
#   Emitting raw JSON inline is error-prone (easy to mistype enum values,
#   forget escaping, or use the deprecated `{"decision":"allow"}` shape that
#   fails Claude Code schema validation). Centralizing keeps every hook
#   future-proof against schema changes.
#
# Public functions (none print a trailing newline aside from `echo`'s default;
# all return 0):
#   hook_emit_warning  <message>      → {"systemMessage": "..."}
#                                       Shown to the user. Does NOT block.
#   hook_emit_deny     <reason>       → PreToolUse deny via hookSpecificOutput
#                                       BLOCKS the tool call.
#   hook_emit_rewrite  <new_command>  → PreToolUse allow with updatedInput.command
#                                       Replaces the Bash command.
#
# Conventions:
#   - Allow-by-silence: when the hook decides to allow without comment, just
#     `exit 0`. Never emit `{"decision":"allow"}` (invalid enum).
#   - All emit functions exit code 0; callers decide whether to `exit 0` after.

# Internal: JSON-escape a string for safe embedding inside double quotes.
# Handles: backslash, double quote, newline, carriage return, tab.
# Does NOT cover all control chars (U+0000..U+001F minus \n\r\t) — they should
# not appear in hook reasons in practice.
#
# Uses bash parameter expansion instead of sed because GNU sed 4.9 on Git Bash
# (Windows) does not reliably match \t / \r / real-newline patterns inside the
# pattern space after a :a;N;$!ba slurp loop, even though it matches them on
# single-line input. The bash form is also faster (no fork) and dependency-
# free.
#
# Backslash MUST be replaced first; otherwise the `\` we insert when escaping
# `"` would itself be doubled by the backslash pass.
_hook_json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\r'/\\r}"
  s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

# Emit a warning visible to the user without blocking the tool call.
# Usage: hook_emit_warning "Something looks off"
hook_emit_warning() {
  local msg
  msg=$(_hook_json_escape "$1")
  echo "{\"systemMessage\":\"${msg}\"}"
}

# Emit a PreToolUse deny decision. BLOCKS the tool call and shows the reason
# to Claude (so it can adapt). Schema:
#   {"hookSpecificOutput":{"hookEventName":"PreToolUse",
#                          "permissionDecision":"deny",
#                          "permissionDecisionReason":"..."}}
hook_emit_deny() {
  local reason
  reason=$(_hook_json_escape "$1")
  echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"${reason}\"}}"
}

# Emit a PreToolUse allow with an updated Bash command. Replaces the command
# the model originally requested. Schema:
#   {"hookSpecificOutput":{"hookEventName":"PreToolUse",
#                          "permissionDecision":"allow",
#                          "updatedInput":{"command":"..."}}}
hook_emit_rewrite() {
  local cmd
  cmd=$(_hook_json_escape "$1")
  echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"allow\",\"updatedInput\":{\"command\":\"${cmd}\"}}}"
}
