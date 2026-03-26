#!/usr/bin/env bash
# Biome format-on-save — PostToolUse on Write|Edit
FILE=$(node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{try{const j=JSON.parse(d);console.log(j.tool_input?.file_path||'')}catch{}})" 2>/dev/null)
[[ -z "$FILE" || "$FILE" == "null" ]] && exit 0

# Only format file types Biome supports
if echo "$FILE" | grep -qE '\.(ts|tsx|js|jsx|mjs|cjs|json|jsonc|css)$'; then
  pnpm exec biome format --write "$FILE" 2>/dev/null || true
fi
