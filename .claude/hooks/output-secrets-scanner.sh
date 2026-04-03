#!/usr/bin/env bash
# output-secrets-scanner.sh — PostToolUse hook for Bash
# Guard: ensure jq is in PATH (Chocolatey on Windows)
export PATH="/c/ProgramData/chocolatey/bin:$PATH"
# Scans outputs for accidentally leaked secrets

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty')

if [ "$TOOL" != "Bash" ]; then
  exit 0
fi

# Handle both tool_output and tool_response field names, and both string and object formats
OUTPUT=$(echo "$INPUT" | jq -r '
  (.tool_output // .tool_response // null) as $out |
  if ($out | type) == "string" then $out
  elif ($out | type) == "object" then ($out.stdout // empty)
  else empty
  end
' 2>/dev/null)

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

exit 0
