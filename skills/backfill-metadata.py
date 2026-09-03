#!/usr/bin/env python3
"""
Backfill `scope` and `auto_invoke` fields in skill frontmatter.

Reads AGENTS.md to map skill_name -> scope from the section headers.
For each .claude/skills/*/SKILL.md, adds missing fields without touching
existing content. Dry-run mode shows planned changes.

Usage:
    python skills/backfill-metadata.py --dry-run
    python skills/backfill-metadata.py
"""
from __future__ import annotations
import argparse
import re
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
AGENTS_MD = PROJECT_ROOT / "AGENTS.md"
SKILLS_DIR = PROJECT_ROOT / ".claude" / "skills"

# Strict regex for skill names used in string interpolation (RFC 4515-safe).
SKILL_NAME_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]*$")

# Section header → scope. Matches "### Meta-skills (orquestacion)" etc.
SECTION_TO_SCOPE = {
    "Meta-skills": "root",
    "Contratos": "contracts",
    "Backend": "backend",
    "Frontend": "frontend",
    "Shared": "shared",
}


def parse_agents_md(path: Path) -> dict[str, str]:
    """Extract skill_name -> scope mapping from the section tables."""
    content = path.read_text(encoding="utf-8")
    skill_to_scope: dict[str, str] = {}
    current_scope: str | None = None

    for line in content.splitlines():
        # Match "### Meta-skills (...)" style headers
        h3 = re.match(r"^###\s+(.+?)(?:\s+\(.*\))?\s*$", line)
        if h3:
            sec_name = h3.group(1).strip()
            current_scope = next(
                (scope for prefix, scope in SECTION_TO_SCOPE.items() if sec_name.startswith(prefix)),
                None,
            )
            continue

        # Match table rows: "| `skill-name` | description | triggers |"
        if current_scope:
            m = re.match(r"^\|\s+`([^`]+)`\s+\|", line)
            if m:
                skill_to_scope[m.group(1)] = current_scope

    return skill_to_scope


def split_frontmatter(content: str) -> tuple[str, str] | None:
    """Returns (frontmatter_body, rest) or None if no frontmatter."""
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n(.*)", content, re.DOTALL)
    if not m:
        return None
    return m.group(1), m.group(2)


def has_field(fm: str, field: str) -> bool:
    # nosemgrep:skills.code-injection.skill-ldap-injection.skill-ldap-injection — field is always a hardcoded string literal; re.escape applied
    return re.search(rf"^{re.escape(field)}\s*:", fm, re.MULTILINE) is not None


def extract_simple_field(fm: str, field: str) -> str | None:
    """Extract a single-line scalar field. Handles inline strings only."""
    # nosemgrep:skills.code-injection.skill-ldap-injection.skill-ldap-injection — field is always a hardcoded string literal; re.escape applied
    m = re.search(rf"^{re.escape(field)}\s*:\s*(.*?)\s*$", fm, re.MULTILINE)
    if not m:
        return None
    val = m.group(1)
    if val.startswith(("'", '"')) and val.endswith(("'", '"')):
        val = val[1:-1]
    return val


def extract_description(fm: str) -> str:
    """Extract description, supporting multiline `>-` or `>` continuation."""
    # Try inline first
    inline = re.search(r"^description\s*:\s*(.+?)\s*$", fm, re.MULTILINE)
    if not inline:
        return ""

    val = inline.group(1).strip()

    # Multiline indicator (>- or >)
    if val.startswith(">"):
        # Collect indented continuation lines after this one
        lines_after_desc = fm.split("\n")
        try:
            idx = next(i for i, ln in enumerate(lines_after_desc) if ln.startswith("description"))
        except StopIteration:
            return val
        cont = []
        for ln in lines_after_desc[idx + 1 :]:
            if not ln.startswith((" ", "\t")) or not ln.strip():
                if ln.strip() and not ln.startswith((" ", "\t")):
                    break
                if not ln.strip():
                    break
            cont.append(ln.strip())
        return " ".join(cont)

    return val


def sanitize_skill_name(name: str) -> str:
    """Validate and sanitize a skill name to prevent injection in string interpolation."""
    if not SKILL_NAME_RE.match(name):
        raise ValueError(f"Invalid skill name (regex {SKILL_NAME_RE.pattern}): {name!r}")
    return name


def generate_auto_invoke(description: str) -> str:
    """Derive a 1-line trigger sentence from the description."""
    if not description:
        return "Use when this skill's domain comes up in the task"
    # Prefer "Use when ..." or "Use this when ..." or "Trigger: ..." subclauses
    for pat in [
        r"(Use when [^.]+)\.?",
        r"(Use this skill when [^.]+)\.?",
        r"(Trigger:\s*[^.]+)\.?",
        r"(Use to [^.]+)\.?",
        r"(Use for [^.]+)\.?",
    ]:
        m = re.search(pat, description)
        if m:
            return m.group(1).strip()
    # Fallback: first sentence, prefixed
    first = re.split(r"\.\s|\.\Z", description, maxsplit=1)[0].strip()
    return f"Use when relevant: {first}"


def escape_yaml_string(s: str) -> str:
    """Escape a string for YAML quoted form."""
    return s.replace("\\", "\\\\").replace('"', '\\"')


def patch_skill(skill_path: Path, skill_to_scope: dict[str, str]) -> tuple[str, str]:
    """Returns (action, detail) where action in {patched, skip, error}."""
    content = skill_path.read_text(encoding="utf-8")
    head = content[:600]
    if "MERGED into" in head:
        return ("skip", "MERGED placeholder")

    split = split_frontmatter(content)
    if not split:
        return ("skip", "no frontmatter")
    fm, body = split

    skill_dir = skill_path.parent.name
    name = sanitize_skill_name(extract_simple_field(fm, "name") or skill_dir)

    has_scope = has_field(fm, "scope")
    has_auto_invoke = has_field(fm, "auto_invoke")

    if has_scope and has_auto_invoke:
        return ("skip", "already complete")

    additions: list[str] = []
    added_fields: list[str] = []

    if not has_scope:
        scope = skill_to_scope.get(name) or skill_to_scope.get(skill_dir) or "shared"
        additions.append(f"scope: {scope}")
        added_fields.append(f"scope={scope}")

    if not has_auto_invoke:
        description = extract_description(fm)
        invoke = generate_auto_invoke(description)
        additions.append("auto_invoke:")
        additions.append(f'  - "{escape_yaml_string(invoke)}"')
        added_fields.append("auto_invoke")

    new_fm = fm.rstrip() + "\n" + "\n".join(additions)
    new_content = f"---\n{new_fm}\n---\n{body}"
    skill_path.write_text(new_content, encoding="utf-8")
    return ("patched", ", ".join(added_fields))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="Show what would change without writing")
    args = ap.parse_args()

    if not AGENTS_MD.exists():
        print(f"ERROR: AGENTS.md not found at {AGENTS_MD}", file=sys.stderr)
        return 1

    skill_to_scope = parse_agents_md(AGENTS_MD)
    print(f"Mapped {len(skill_to_scope)} skills from AGENTS.md sections")

    counts = {"patched": 0, "skip": 0, "error": 0}
    details: list[tuple[str, str, str]] = []

    skill_files = sorted(SKILLS_DIR.glob("*/SKILL.md"))
    for sp in skill_files:
        if args.dry_run:
            content = sp.read_text(encoding="utf-8")
            head = content[:600]
            if "MERGED into" in head:
                counts["skip"] += 1
                details.append((sp.parent.name, "skip", "MERGED placeholder"))
                continue
            split = split_frontmatter(content)
            if not split:
                counts["skip"] += 1
                details.append((sp.parent.name, "skip", "no frontmatter"))
                continue
            fm, _ = split
            has_scope = has_field(fm, "scope")
            has_auto_invoke = has_field(fm, "auto_invoke")
            if has_scope and has_auto_invoke:
                counts["skip"] += 1
                details.append((sp.parent.name, "skip", "already complete"))
                continue
            name = sanitize_skill_name(extract_simple_field(fm, "name") or sp.parent.name)
            scope = skill_to_scope.get(name) or skill_to_scope.get(sp.parent.name) or "shared"
            description = extract_description(fm)
            invoke = generate_auto_invoke(description)
            added = []
            if not has_scope:
                added.append(f"scope={scope}")
            if not has_auto_invoke:
                added.append(f'auto_invoke="{invoke[:60]}..."')
            counts["patched"] += 1
            details.append((sp.parent.name, "would-patch", ", ".join(added)))
        else:
            try:
                action, detail = patch_skill(sp, skill_to_scope)
                counts[action] = counts.get(action, 0) + 1
                details.append((sp.parent.name, action, detail))
            except Exception as e:  # noqa: BLE001
                counts["error"] += 1
                details.append((sp.parent.name, "error", str(e)))

    # Report
    for name, action, detail in details:
        if action != "skip" or "MERGED" in detail or "complete" in detail:
            tag = "[" + action.upper() + "]"
            print(f"{tag:14} {name:40} {detail}")

    print()
    print(f"Total: {len(skill_files)} | Patched: {counts.get('patched', 0)} | Skipped: {counts['skip']} | Errors: {counts.get('error', 0)}")
    return 0 if counts.get("error", 0) == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
