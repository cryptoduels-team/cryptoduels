#!/usr/bin/env bash
# typecheck-on-save.sh — PostToolUse hook for Write/Edit
# Guard: ensure jq is in PATH (Chocolatey on Windows)
export PATH="/c/ProgramData/chocolatey/bin:$PATH"
# Lightweight syntax check using Biome's parser (not full tsc).
# Full typecheck runs at build time (turbo run build) — not per-edit.

INPUT=$(cat)
TOOL=$(echo "$INPUT" | jq -r '.tool_name // empty')

if [ "$TOOL" != "Write" ] && [ "$TOOL" != "Edit" ]; then
  exit 0
fi

FILE=$(echo "$INPUT" | jq -r '.tool_input.file_path // empty')

if [ -z "$FILE" ]; then
  exit 0
fi

# Only TypeScript source files
if ! echo "$FILE" | grep -qEi '\.(ts|tsx)$'; then
  exit 0
fi

# Skip non-source files
if echo "$FILE" | grep -qEi '(\.d\.ts|\.test\.|\.spec\.|node_modules|\.next)'; then
  exit 0
fi

# Use Biome check (fast — parser only, no full type resolution)
# This catches syntax errors, import issues, and lint violations in < 500ms
if command -v npx &>/dev/null && [ -f "biome.json" ]; then
  ERRORS=$(pnpm exec biome check --no-errors-on-unmatched "$FILE" 2>&1 | grep -i "error\|invalid" | head -5)
  if [ -n "$ERRORS" ]; then
    ERRORS_ESCAPED=$(echo "$ERRORS" | sed 's/"/\\"/g' | tr '\n' ' ')
    echo "{\"systemMessage\":\"Biome errors in $(basename "$FILE"): ${ERRORS_ESCAPED}\"}"
  fi
fi

# Dead import detection
UNUSED=$(pnpm exec biome lint --only=lint/correctness/noUnusedImports "$FILE" 2>&1 | head -5)
if [ -n "$UNUSED" ] && echo "$UNUSED" | grep -q "noUnusedImports"; then
  UNUSED_ESCAPED=$(echo "$UNUSED" | sed 's/"/\\"/g' | tr '\n' ' ')
  echo "{\"systemMessage\":\"Unused imports in $(basename "$FILE"): ${UNUSED_ESCAPED}\"}"
fi

exit 0
