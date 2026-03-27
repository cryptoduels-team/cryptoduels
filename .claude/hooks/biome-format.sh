#!/usr/bin/env bash
# Biome format-on-save — PostToolUse on Write|Edit
INPUT=$(cat)
FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty' 2>/dev/null)
[[ -z "$FILE" || "$FILE" == "null" ]] && exit 0

# Only format file types Biome supports
if echo "$FILE" | grep -qE '\.(ts|tsx|js|jsx|mjs|cjs|json|jsonc|css)$'; then
  OUTPUT=$(pnpm exec biome format --write "$FILE" 2>&1)
  if [ $? -ne 0 ]; then
    echo "Biome format failed for $(basename "$FILE"): $OUTPUT"
  fi
fi
