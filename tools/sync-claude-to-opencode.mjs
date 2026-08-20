#!/usr/bin/env node

/**
 * sync-claude-to-opencode.mjs
 *
 * Copies project Claude assets (skills) to the OpenCode layout so OpenCode + OMO
 * load them. `.claude/` remains the canonical source of truth (P3 of the
 * multi-agent migration plan). This script is idempotent ÔÇö run after editing
 * any skill in `.claude/skills/`.
 *
 * Source     ÔåÆ Target
 *   .claude/skills/<name>/* ÔåÆ .opencode/skills/<name>/* (recursive copy)
 *
 * Flags:
 *   --dry-run   Show what would change without writing
 *   --group=<g> Sync only skills listed in `.claude/skills/update-skills/groups.yaml`
 *               under group <g> (blockchain, web3, frontend, ...)
 *   --clean     Remove .opencode/skills before syncing (full rebuild)
 */

import { existsSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const SKILLS_SRC = join(PROJECT_ROOT, '.claude', 'skills');
const SKILLS_DST = join(PROJECT_ROOT, '.opencode', 'skills');
const GROUPS_YAML = join(SKILLS_SRC, 'update-skills', 'groups.yaml');

// Project slash commands. Canonical source lives in the repo at .opencode/command/.
// `opencode run` (headless) only discovers commands from the global OMO dir, so we
// mirror them there too. The TUI reads the project dir directly.
const COMMANDS_SRC = join(PROJECT_ROOT, '.opencode', 'command');
const COMMANDS_GLOBAL = join(homedir(), '.config', 'opencode', 'commands');

const { values: flags } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    group: { type: 'string' },
    clean: { type: 'boolean', default: false },
  },
});

const DRY_RUN = flags['dry-run'];

function log(message) {
  process.stdout.write(`${message}\n`);
}

async function listSkills() {
  const entries = await readdir(SKILLS_SRC, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.'))
    .map((e) => e.name);
}

async function loadGroupSkills(groupName) {
  if (!existsSync(GROUPS_YAML)) {
    throw new Error(`groups.yaml not found at ${GROUPS_YAML}`);
  }
  const raw = await readFile(GROUPS_YAML, 'utf-8');
  // Lightweight YAML parser ÔÇö only the structure groups.yaml uses
  const lines = raw.split('\n');
  let inGroup = false;
  let currentGroup = null;
  const skills = [];
  for (const line of lines) {
    const groupMatch = line.match(/^ {2}([a-z][a-z0-9_-]*):\s*$/);
    if (groupMatch) {
      currentGroup = groupMatch[1];
      inGroup = currentGroup === groupName;
      continue;
    }
    if (inGroup) {
      const skillMatch = line.match(/^\s+-\s+([a-zA-Z0-9_-]+)/);
      if (skillMatch) skills.push(skillMatch[1]);
    }
  }
  if (skills.length === 0) {
    throw new Error(`Group "${groupName}" not found or empty in groups.yaml`);
  }
  return skills;
}

async function syncSkill(name) {
  const src = join(SKILLS_SRC, name);
  const dst = join(SKILLS_DST, name);
  if (!existsSync(src)) {
    log(`  SKIP ${name} (not in source)`);
    return { synced: false };
  }
  const srcStat = await stat(src);
  if (!srcStat.isDirectory()) {
    log(`  SKIP ${name} (not a directory)`);
    return { synced: false };
  }
  if (DRY_RUN) {
    log(`  WOULD COPY ${name}`);
    return { synced: true };
  }
  await rm(dst, { recursive: true, force: true });
  await cp(src, dst, { recursive: true, dereference: true });
  log(`  OK ${name}`);
  return { synced: true };
}

async function main() {
  if (!existsSync(SKILLS_SRC)) {
    log(`ERROR: source missing at ${SKILLS_SRC}`);
    process.exit(1);
  }

  if (flags.clean && !DRY_RUN) {
    log(`Cleaning ${SKILLS_DST}...`);
    await rm(SKILLS_DST, { recursive: true, force: true });
  }
  await mkdir(SKILLS_DST, { recursive: true });

  let skills;
  if (flags.group) {
    log(`Syncing group: ${flags.group}`);
    skills = await loadGroupSkills(flags.group);
  } else {
    log('Syncing ALL skills');
    skills = await listSkills();
  }
  log(`Source: ${SKILLS_SRC}`);
  log(`Target: ${SKILLS_DST}`);
  log(`Mode:   ${DRY_RUN ? 'DRY-RUN (no writes)' : 'WRITE'}`);
  log(`Count:  ${skills.length}`);
  log('');

  const results = { synced: 0, skipped: 0 };
  for (const name of skills) {
    const r = await syncSkill(name);
    if (r.synced) results.synced++;
    else results.skipped++;
  }
  log('');
  log(`Done. Synced=${results.synced} Skipped=${results.skipped}`);

  await syncCommands();
}

// Mirror project slash commands to the global OMO commands dir so `opencode run`
// (headless) can discover them. The repo copy at .opencode/command/ stays canonical.
async function syncCommands() {
  if (!existsSync(COMMANDS_SRC)) {
    log('');
    log('Commands: no .opencode/command/ dir ÔÇö skipping');
    return;
  }
  const entries = await readdir(COMMANDS_SRC, { withFileTypes: true });
  const cmds = entries.filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name);
  log('');
  log(`Commands: ${cmds.length} ÔåÆ ${COMMANDS_GLOBAL}`);
  if (DRY_RUN) {
    for (const name of cmds) log(`  WOULD COPY ${name}`);
    return;
  }
  await mkdir(COMMANDS_GLOBAL, { recursive: true });
  for (const name of cmds) {
    await cp(join(COMMANDS_SRC, name), join(COMMANDS_GLOBAL, name), { dereference: true });
    log(`  OK ${name}`);
  }
}

main().catch((err) => {
  log(`ERROR: ${err.message}`);
  process.exit(1);
});
