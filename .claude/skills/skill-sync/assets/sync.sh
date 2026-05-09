#!/usr/bin/env bash
# ============================================================================
# sync.sh — Generate auto-invoke skill tables in AGENTS.md from SKILL.md
#            frontmatter across .claude/skills/*/SKILL.md
#
# Usage:
#   ./sync.sh                  # Update AGENTS.md
#   ./sync.sh --dry-run        # Print what would be written, don't modify
#   ./sync.sh --scope contracts # Only process skills with scope=contracts
#   ./sync.sh --dry-run --scope frontend
# ============================================================================
set -euo pipefail

# --- Resolve project root (two levels up from .claude/skills/skill-sync/assets/) ---
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"

SKILLS_DIR="$PROJECT_ROOT/.claude/skills"
AGENTS_FILE="$PROJECT_ROOT/AGENTS.md"

DRY_RUN=false
SCOPE_FILTER=""

# --- Parse flags ---
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    --scope)
      SCOPE_FILTER="$2"
      shift 2
      ;;
    *)
      echo "Unknown flag: $1" >&2
      echo "Usage: $0 [--dry-run] [--scope <scope>]" >&2
      exit 1
      ;;
  esac
done

# --- Validate ---
if [[ ! -d "$SKILLS_DIR" ]]; then
  echo "ERROR: Skills directory not found at $SKILLS_DIR" >&2
  exit 1
fi

if [[ ! -f "$AGENTS_FILE" ]]; then
  echo "ERROR: AGENTS.md not found at $AGENTS_FILE" >&2
  exit 1
fi

# --- Extract frontmatter field from a SKILL.md file ---
# Uses only POSIX-compatible sed/awk (no GNU-only flags)
extract_field() {
  local file="$1"
  local field="$2"
  # Read between --- markers, find the field line.
  # `sub(/\r$/, "")` strips trailing CR so CRLF files (Windows) match correctly.
  awk '
    { sub(/\r$/, "") }
    /^---$/ { block++; next }
    block == 1 && /^'"$field"':/ {
      sub(/^'"$field"':[ ]*/, "")
      # Remove surrounding quotes if present
      gsub(/^["'"'"']|["'"'"']$/, "")
      print
    }
  ' "$file"
}

# --- Extract auto_invoke list items from SKILL.md ---
extract_auto_invoke() {
  local file="$1"
  local in_frontmatter=0
  local in_auto_invoke=0
  local items=""

  while IFS= read -r line; do
    # Strip trailing carriage return — handle CRLF files (Windows)
    line="${line%$'\r'}"
    # Track frontmatter boundaries
    if [[ "$line" == "---" ]]; then
      in_frontmatter=$((in_frontmatter + 1))
      if [[ $in_frontmatter -ge 2 ]]; then
        break
      fi
      continue
    fi

    if [[ $in_frontmatter -eq 1 ]]; then
      # Check if we hit auto_invoke key
      if [[ "$line" =~ ^auto_invoke: ]]; then
        in_auto_invoke=1
        continue
      fi

      # If in auto_invoke block, collect list items
      if [[ $in_auto_invoke -eq 1 ]]; then
        # List item: starts with "  -" or "- "
        if [[ "$line" =~ ^[[:space:]]*-[[:space:]]+(.*) ]]; then
          local item="${BASH_REMATCH[1]}"
          # Strip surrounding quotes
          item="${item#\"}"
          item="${item%\"}"
          item="${item#\'}"
          item="${item%\'}"
          if [[ -n "$items" ]]; then
            items="$items|$item"
          else
            items="$item"
          fi
        else
          # Non-list line means auto_invoke block ended
          in_auto_invoke=0
        fi
      fi
    fi
  done < "$file"

  echo "$items"
}

# --- Scope → Section mapping ---
scope_to_section() {
  local scope="$1"
  case "$scope" in
    root)       echo "Meta-skills (orquestacion)" ;;
    contracts)  echo "Contratos (scope: contracts, vault, resolver)" ;;
    frontend)   echo "Frontend (scope: frontend, lobby, games, wallet)" ;;
    backend)    echo "Backend (scope: worker, ws)" ;;
    shared)     echo "Shared (scope: shared)" ;;
    typescript) echo "TypeScript" ;;
    testing)    echo "Testing" ;;
    debugging)  echo "Debugging" ;;
    devops)     echo "DevOps / CI / Seguridad" ;;
    observability) echo "Observabilidad" ;;
    architecture)  echo "Arquitectura y Patrones" ;;
    *)          echo "Other ($scope)" ;;
  esac
}

# --- Ordered list of scope sections for output ---
SCOPE_ORDER=(
  root
  contracts
  backend
  frontend
  typescript
  architecture
  testing
  debugging
  devops
  observability
  shared
)

# --- Collect skill data ---
declare -A SCOPE_SKILLS
MISSING_METADATA=()
TOTAL_SKILLS=0
PROCESSED_SKILLS=0

for skill_file in "$SKILLS_DIR"/*/SKILL.md; do
  [[ -f "$skill_file" ]] || continue
  TOTAL_SKILLS=$((TOTAL_SKILLS + 1))

  skill_dir="$(basename "$(dirname "$skill_file")")"

  # Skip MERGED placeholders — skills whose SKILL.md only points to another skill.
  # Per skill-sync.md docs: "Excluir skills MERGED: skills cuyo SKILL.md contenga
  # 'MERGED into' en las primeras 5 líneas".
  if head -n 5 "$skill_file" | grep -q "MERGED into"; then
    continue
  fi

  name="$(extract_field "$skill_file" "name")"
  scope="$(extract_field "$skill_file" "scope")"
  trigger="$(extract_field "$skill_file" "trigger")"
  auto_invoke_raw="$(extract_auto_invoke "$skill_file")"
  auto_invoke_inline="$(extract_field "$skill_file" "auto_invoke")"

  # Validate required fields. Fix the missing-field message to include a space.
  if [[ -z "$name" ]]; then
    MISSING_METADATA+=("$skill_dir (missing: name)")
    continue
  fi
  if [[ -z "$scope" ]]; then
    MISSING_METADATA+=("$skill_dir (missing: scope)")
    continue
  fi

  # auto_invoke can be either:
  #   - a YAML list (extract_auto_invoke returns piped items)
  #   - the literal scalar `false` (means "manual only, never auto-invoke")
  # Both are valid. Skip skills that opt out of auto-invocation.
  if [[ "$auto_invoke_inline" == "false" ]]; then
    continue
  fi

  if [[ -z "$auto_invoke_raw" ]]; then
    MISSING_METADATA+=("$skill_dir (missing: auto_invoke)")
    continue
  fi

  # Apply scope filter if set
  if [[ -n "$SCOPE_FILTER" && "$scope" != "$SCOPE_FILTER" ]]; then
    continue
  fi

  PROCESSED_SKILLS=$((PROCESSED_SKILLS + 1))

  # Build table row: first auto_invoke item as Accion
  IFS='|' read -ra invoke_items <<< "$auto_invoke_raw"
  first_action="${invoke_items[0]}"

  # Build trigger string from trigger field (trimmed)
  trigger_short="$trigger"
  if [[ ${#trigger_short} -gt 80 ]]; then
    trigger_short="${trigger_short:0:77}..."
  fi

  # Table row
  row="| ${first_action} | \`${name}\` | ${trigger_short} |"

  # Append to scope bucket
  if [[ -n "${SCOPE_SKILLS[$scope]+x}" ]]; then
    SCOPE_SKILLS[$scope]="${SCOPE_SKILLS[$scope]}"$'\n'"$row"
  else
    SCOPE_SKILLS[$scope]="$row"
  fi
done

# --- Generate the skills section ---
generate_section() {
  local output=""
  output+="## Skills — Auto-invocacion"$'\n'
  output+=""$'\n'
  output+="Skills ubicadas en \`.claude/skills/\`. Para otros agentes, ejecutar \`./skills/setup.sh --all\` para crear symlinks."$'\n'
  output+=""$'\n'

  for scope in "${SCOPE_ORDER[@]}"; do
    # Skip if scope filter active and doesn't match
    if [[ -n "$SCOPE_FILTER" && "$scope" != "$SCOPE_FILTER" ]]; then
      continue
    fi

    if [[ -n "${SCOPE_SKILLS[$scope]+x}" ]]; then
      local section_title
      section_title="$(scope_to_section "$scope")"
      output+="### ${section_title}"$'\n'
      output+=""$'\n'
      output+="| Accion | Skill | Trigger |"$'\n'
      output+="|--------|-------|---------|"$'\n'
      output+="${SCOPE_SKILLS[$scope]}"$'\n'
      output+=""$'\n'
    fi
  done

  # Handle any scopes not in SCOPE_ORDER
  for scope in "${!SCOPE_SKILLS[@]}"; do
    local found=false
    for known in "${SCOPE_ORDER[@]}"; do
      if [[ "$scope" == "$known" ]]; then
        found=true
        break
      fi
    done
    if [[ "$found" == false ]]; then
      if [[ -n "$SCOPE_FILTER" && "$scope" != "$SCOPE_FILTER" ]]; then
        continue
      fi
      local section_title
      section_title="$(scope_to_section "$scope")"
      output+="### ${section_title}"$'\n'
      output+=""$'\n'
      output+="| Accion | Skill | Trigger |"$'\n'
      output+="|--------|-------|---------|"$'\n'
      output+="${SCOPE_SKILLS[$scope]}"$'\n'
      output+=""$'\n'
    fi
  done

  echo -n "$output"
}

NEW_SECTION="$(generate_section)"

# --- Replace section in AGENTS.md ---
if $DRY_RUN; then
  echo "=== DRY RUN — would replace '## Skills — Auto-invocacion' section in AGENTS.md ==="
  echo ""
  echo "$NEW_SECTION"
  echo "=== END DRY RUN ==="
else
  # Strategy: read AGENTS.md, replace from "## Skills — Auto-invocacion" to EOF
  # (since this section is always at the end of the file)
  # Find the line number where the section starts
  section_start=""
  line_num=0
  while IFS= read -r line; do
    line_num=$((line_num + 1))
    # Strip trailing CR — handle CRLF AGENTS.md (Windows)
    line="${line%$'\r'}"
    if [[ "$line" == "## Skills — Auto-invocacion" || "$line" == "## Skills — Auto-invocación" ]]; then
      section_start=$line_num
      break
    fi
  done < "$AGENTS_FILE"

  if [[ -z "$section_start" ]]; then
    echo "WARNING: Section '## Skills — Auto-invocacion' not found in AGENTS.md." >&2
    echo "Appending section at the end." >&2
    echo "" >> "$AGENTS_FILE"
    echo "$NEW_SECTION" >> "$AGENTS_FILE"
  else
    # Keep everything before the section, append new section
    head_content="$(head -n $((section_start - 1)) "$AGENTS_FILE")"
    {
      echo "$head_content"
      echo "$NEW_SECTION"
    } > "$AGENTS_FILE"
  fi

  echo "Updated AGENTS.md successfully."
fi

# --- Report ---
echo ""
echo "Skills processed: $PROCESSED_SKILLS / $TOTAL_SKILLS"

if [[ ${#MISSING_METADATA[@]} -gt 0 ]]; then
  echo ""
  echo "WARNING: Skills missing required metadata:"
  for entry in "${MISSING_METADATA[@]}"; do
    echo "  - $entry"
  done
fi
