#!/usr/bin/env bash
# security-gate.sh — PreToolUse hook for Write/Edit
# Warns about security anti-patterns in source code

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'ERR_MSG="[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND"; echo "$ERR_MSG" >> "$HOOK_LOG" 2>/dev/null; echo "{\"decision\":\"allow\",\"systemMessage\":\"[HOOK ERROR] Check .claude/hooks/hook-errors.log — $HOOK_NAME failed\"}" >&1; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse tool name — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ "$TOOL" != "Write" ] && [ "$TOOL" != "Edit" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

# Get content to scan — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  CONTENT=$(echo "$INPUT" | jq -r '.tool_input.content // .tool_input.new_string // empty' 2>/dev/null)
else
  CONTENT=$(echo "$INPUT" | sed -n 's/.*"content"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  if [ -z "$CONTENT" ]; then
    CONTENT=$(echo "$INPUT" | sed -n 's/.*"new_string"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  fi
fi

if [ -z "$CONTENT" ]; then
  echo '{"decision":"allow"}'
  exit 0
fi

WARNINGS=""

if echo "$CONTENT" | grep -qEi '(ANTHROPIC_API_KEY|OPENAI_API_KEY|OPERATOR_PRIVATE_KEY|DEPLOYER_PRIVATE_KEY)\s*=\s*["\x27]?[a-zA-Z0-9_-]{20,}'; then
  WARNINGS="${WARNINGS}Hardcoded API key/secret detected. "
fi

if echo "$CONTENT" | grep -qE '0x[0-9a-fA-F]{64}'; then
  WARNINGS="${WARNINGS}Hardcoded private key (64 hex chars). "
fi

if echo "$CONTENT" | grep -qEi 'eval\s*\(.*(\$|`|var|let|const|param|arg|input|req)'; then
  WARNINGS="${WARNINGS}eval() with dynamic content — potential code injection. "
fi

if echo "$CONTENT" | grep -qEi '\.innerHTML\s*='; then
  WARNINGS="${WARNINGS}innerHTML assignment — potential XSS. "
fi

if echo "$CONTENT" | grep -qEi "(md5|sha1)\s*\(" && echo "$CONTENT" | grep -qEi "password|passwd|pwd"; then
  WARNINGS="${WARNINGS}Weak hash (MD5/SHA1) for passwords. "
fi

if echo "$CONTENT" | grep -qE 'wss?://.*[?&]api[_-]?key='; then
  WARNINGS="${WARNINGS}API key in URL — use headers instead. "
fi

if [ -n "$WARNINGS" ]; then
  # Escape for JSON
  WARNINGS_ESCAPED=$(echo "$WARNINGS" | sed 's/"/\\"/g')
  echo "{\"decision\":\"allow\",\"systemMessage\":\"SECURITY WARNING: ${WARNINGS_ESCAPED}Review before proceeding.\"}"
else
  echo '{"decision":"allow"}'
fi
