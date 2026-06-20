#!/usr/bin/env bash
set -euo pipefail

# CryptoDuels Skills Setup
# Creates symlinks/copies for multi-agent support (.codex, .gemini)
# Usage: ./skills/setup.sh [--opencode|--codex|--gemini|--all]
#
# Skills are authored in .opencode/skills/ (source of truth).
# This script creates symlinks (Mac/Linux) or junctions (Windows) so that
# other AI agents (.codex, .gemini) can discover the same skills.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
SKILLS_SRC="$PROJECT_DIR/.opencode/skills"

# ---------- colors ----------
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

# ---------- helpers ----------
info()  { echo -e "${CYAN}[info]${NC}  $*"; }
ok()    { echo -e "${GREEN}[ok]${NC}    $*"; }
warn()  { echo -e "${YELLOW}[warn]${NC}  $*"; }
err()   { echo -e "${RED}[error]${NC} $*"; }

detect_os() {
  case "$(uname -s)" in
    Linux*)  echo "linux"  ;;
    Darwin*) echo "macos"  ;;
    MINGW*|MSYS*|CYGWIN*) echo "windows" ;;
    *)       echo "unknown" ;;
  esac
}

# Create a link from $1 (target dir) to $2 (source dir)
link_skills() {
  local target_dir="$1"
  local source_dir="$2"
  local os="$3"

  # Ensure parent exists
  mkdir -p "$(dirname "$target_dir")"

  # Remove existing target if it's a symlink/junction
  if [ -L "$target_dir" ] || [ -d "$target_dir" ]; then
    warn "Removing existing $target_dir"
    rm -rf "$target_dir"
  fi

  case "$os" in
    linux|macos)
      ln -s "$source_dir" "$target_dir"
      ok "Symlink: $target_dir -> $source_dir"
      ;;
    windows)
      # Try junction first (no admin needed), fall back to copy
      local win_target win_source
      win_target="$(cygpath -w "$target_dir" 2>/dev/null || echo "$target_dir")"
      win_source="$(cygpath -w "$source_dir" 2>/dev/null || echo "$source_dir")"
      if cmd //c "mklink /J \"$win_target\" \"$win_source\"" > /dev/null 2>&1; then
        ok "Junction: $target_dir -> $source_dir"
      else
        warn "Junction failed, falling back to copy"
        cp -r "$source_dir" "$target_dir"
        ok "Copied: $source_dir -> $target_dir"
      fi
      ;;
    *)
      warn "Unknown OS, falling back to copy"
      cp -r "$source_dir" "$target_dir"
      ok "Copied: $source_dir -> $target_dir"
      ;;
  esac
}

# Generate AGENTS.md skills routing section from SKILL.md frontmatter
generate_agents_md() {
  local agents_file="$PROJECT_DIR/AGENTS.md"

  if [ ! -f "$agents_file" ]; then
    warn "AGENTS.md not found, skipping generation"
    return
  fi

  info "AGENTS.md already exists — skills routing managed separately"
  info "Run this script with --generate-agents to regenerate the skills section"
}

# Sync AGENTS.md → CLAUDE.md / GEMINI.md / CODEX.md in subdirectories
# Skips root CLAUDE.md (has project-specific content)
sync_agents_md() {
  info "Syncing AGENTS.md files to agent-specific filenames..."

  # Marker used to identify copies managed by this script
  local MARKER="# AUTO-SYNCED FROM AGENTS.md — DO NOT EDIT MANUALLY"

  # Find all AGENTS.md files (excluding node_modules, .git, etc.)
  local agents_files
  agents_files=$(find "$PROJECT_DIR" \
    -name "AGENTS.md" \
    -not -path "*/node_modules/*" \
    -not -path "*/.git/*" \
    -not -path "*/dist/*" \
    -not -path "*/build/*" \
    -not -path "*/.next/*" \
    2>/dev/null || true)

  if [ -z "$agents_files" ]; then
    warn "No AGENTS.md files found"
    return
  fi

  local count=0

  while IFS= read -r agents_file; do
    local dir
    dir="$(dirname "$agents_file")"

    # Determine which target files to create
    local targets=("CLAUDE.md" "GEMINI.md" "CODEX.md")

    for target_name in "${targets[@]}"; do
      local target_file="$dir/$target_name"

      # NEVER overwrite root CLAUDE.md — it has project-specific content
      if [ "$target_name" = "CLAUDE.md" ] && [ "$dir" = "$PROJECT_DIR" ]; then
        info "Skipping root CLAUDE.md (project-specific content)"
        continue
      fi

      # Skip if target exists and is NOT a managed copy (user-authored)
      if [ -f "$target_file" ]; then
        if ! head -1 "$target_file" | grep -q "AUTO-SYNCED FROM AGENTS.md"; then
          warn "Skipping $target_file (user-authored, no sync marker)"
          continue
        fi
      fi

      # Copy AGENTS.md → target with marker
      {
        echo "$MARKER"
        echo "# Source: $(basename "$dir")/AGENTS.md"
        echo ""
        cat "$agents_file"
      } > "$target_file"

      ok "Synced: $agents_file -> $target_file"
      count=$((count + 1))
    done
  done <<< "$agents_files"

  info "Synced $count files total"
}

# ---------- main ----------
usage() {
  echo "Usage: $0 [--claude|--codex|--gemini|--all] [--generate-agents] [--sync-md]"
  echo ""
  echo "Options:"
  echo "  --opencode         Verify .opencode/skills/ exists (source of truth)"
  echo "  --codex            Link/copy skills to .codex/skills/"
  echo "  --gemini           Link/copy skills to .gemini/skills/"
  echo "  --all              All of the above"
  echo "  --generate-agents  Regenerate AGENTS.md skills section"
  echo "  --sync-md          Sync AGENTS.md -> CLAUDE.md/GEMINI.md/CODEX.md in subdirs"
  echo ""
  echo "Default (no args): --all"
}

# Validate source exists
if [ ! -d "$SKILLS_SRC" ]; then
  err "Skills source not found: $SKILLS_SRC"
  err "Skills must be authored in .opencode/skills/ first"
  exit 1
fi

OS="$(detect_os)"
info "Detected OS: $OS"
info "Skills source: $SKILLS_SRC"

# Count skills
SKILL_COUNT=$(find "$SKILLS_SRC" -maxdepth 2 -name "SKILL.md" | wc -l | tr -d ' ')
info "Found $SKILL_COUNT skills"

# Parse args
DO_OPENCODE=false
DO_CODEX=false
DO_GEMINI=false
DO_GENERATE=false
DO_SYNC_MD=false

if [ $# -eq 0 ]; then
  DO_OPENCODE=true
  DO_CODEX=true
  DO_GEMINI=true
fi

while [ $# -gt 0 ]; do
  case "$1" in
    --opencode)  DO_OPENCODE=true  ;;
    --codex)   DO_CODEX=true   ;;
    --gemini)  DO_GEMINI=true  ;;
    --all)     DO_OPENCODE=true; DO_CODEX=true; DO_GEMINI=true ;;
    --generate-agents) DO_GENERATE=true ;;
    --sync-md)  DO_SYNC_MD=true ;;
    -h|--help) usage; exit 0   ;;
    *)         err "Unknown option: $1"; usage; exit 1 ;;
  esac
  shift
done

echo ""

# OpenCode (source of truth — just verify)
if $DO_OPENCODE; then
  info "Verifying .opencode/skills/ ..."
  if [ -d "$SKILLS_SRC" ]; then
    ok ".opencode/skills/ exists ($SKILL_COUNT skills)"
  else
    err ".opencode/skills/ missing!"
    exit 1
  fi
fi

# Codex
if $DO_CODEX; then
  info "Setting up .codex/skills/ ..."
  link_skills "$PROJECT_DIR/.codex/skills" "$SKILLS_SRC" "$OS"
fi

# Gemini
if $DO_GEMINI; then
  info "Setting up .gemini/skills/ ..."
  link_skills "$PROJECT_DIR/.gemini/skills" "$SKILLS_SRC" "$OS"
fi

# Generate AGENTS.md
if $DO_GENERATE; then
  generate_agents_md
fi

# Sync AGENTS.md -> CLAUDE.md/GEMINI.md/CODEX.md
if $DO_SYNC_MD; then
  sync_agents_md
fi

echo ""
ok "Skills setup complete!"
echo ""

# Summary
echo "  Source:  .opencode/skills/ ($SKILL_COUNT skills)"
$DO_CODEX  && echo "  Linked:  .codex/skills/"
$DO_GEMINI && echo "  Linked:  .gemini/skills/"
echo ""
