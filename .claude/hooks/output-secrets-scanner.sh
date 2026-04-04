#!/usr/bin/env bash
# output-secrets-scanner.sh — PostToolUse hook for Bash
# Scans outputs for accidentally leaked secrets

HOOK_NAME="$(basename "$0")"
# Errors logged to: .claude/hooks/hook-errors.log
HOOK_LOG="$(cd "$(dirname "$0")" && pwd)/hook-errors.log"
trap 'echo "[$(date +%H:%M:%S)] $HOOK_NAME:$LINENO — $BASH_COMMAND" >> "$HOOK_LOG" 2>/dev/null; exit 0' ERR
set -eE

export PATH="/c/ProgramData/chocolatey/bin:$PATH"

INPUT=$(cat)

# Parse tool name — with jq if available, fallback to sed
if command -v jq &>/dev/null; then
  TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty' 2>/dev/null)
else
  TOOL=$(echo "$INPUT" | sed -n 's/.*"tool_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
fi

if [ "$TOOL" != "Bash" ]; then
  exit 0
fi

# Extract output — with jq if available, fallback to grep
OUTPUT=""
if command -v jq &>/dev/null; then
  OUTPUT=$(echo "$INPUT" | jq -r '
    (.tool_output // .tool_response // null) as $out |
    if ($out | type) == "string" then $out
    elif ($out | type) == "object" then ($out.stdout // empty)
    else empty
    end
  ' 2>/dev/null)
else
  # Fallback: try to extract stdout or tool_output as string
  OUTPUT=$(echo "$INPUT" | sed -n 's/.*"stdout"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  if [ -z "$OUTPUT" ]; then
    OUTPUT=$(echo "$INPUT" | sed -n 's/.*"tool_output"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)
  fi
fi

if [ -z "$OUTPUT" ]; then
  exit 0
fi

WARNINGS=""

# API key patterns
if echo "$OUTPUT" | grep -qEi 'sk-[a-zA-Z0-9]{32,}'; then
  WARNINGS="${WARNINGS}Possible OpenAI API key in output. "
fi
if echo "$OUTPUT" | grep -qEi 'sk-ant-[a-zA-Z0-9]{32,}'; then
  WARNINGS="${WARNINGS}Possible Anthropic API key in output. "
fi
if echo "$OUTPUT" | grep -qEi 'AKIA[0-9A-Z]{16}'; then
  WARNINGS="${WARNINGS}Possible AWS Access Key in output. "
fi
if echo "$OUTPUT" | grep -qEi 'ghp_[a-zA-Z0-9]{36}'; then
  WARNINGS="${WARNINGS}Possible GitHub token in output. "
fi
if echo "$OUTPUT" | grep -qE '0x[0-9a-fA-F]{64}'; then
  WARNINGS="${WARNINGS}Possible private key (64 hex chars) in output. "
fi
if echo "$OUTPUT" | grep -qEi 'eyJ[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\.'; then
  WARNINGS="${WARNINGS}Possible JWT token in output. "
fi

if [ -n "$WARNINGS" ]; then
  WARNINGS_ESCAPED=$(echo "$WARNINGS" | sed 's/"/\\"/g')
  echo "{\"systemMessage\":\"SECRETS DETECTED in command output: ${WARNINGS_ESCAPED}Do NOT share this output.\"}"
fi
