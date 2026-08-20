#!/usr/bin/env node
/**
 * claude-sync.mjs — Convert OpenCode SKILL.md → Claude Code SKILL.md.
 *
 * Deterministic converter: reads `.opencode/skills/<name>/SKILL.md`,
 * converts frontmatter to Claude Code format, writes to
 * `.claude/skills/<name>/SKILL.md`.
 *
 * Usage:
 *   node claude-sync.mjs              # Full sync
 *   node claude-sync.mjs --dry-run    # Preview
 *   node claude-sync.mjs --check      # CI check
 */

import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// --- Frontmatter parse (pattern from sync.mjs) ---
function parseFrontmatter(content) {
  var trimmed = content.replace(/\r\n/g, '\n');
  var m = trimmed.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return null;
  var fields = {}, currentKey = null, inBlockScalar = false;
  for (var line of m[1].split('\n')) {
    var lm = line.match(/^[\s-]+-\s+(.+)$/);
    if (lm && currentKey) {
      fields[currentKey] = fields[currentKey] || [];
      fields[currentKey].push(lm[1].replace(/^["']|["']$/g, '').trim());
      inBlockScalar = false;
      continue;
    }
    var km = line.match(/^(\w[\w-]*):\s*(.*)$/);
    if (km) {
      currentKey = km[1]; var v = km[2].trim();
      inBlockScalar = /^[>|]-?\s*$/.test(v);
      if (v === 'false') { fields[currentKey] = false; }
      else if (v === 'true') { fields[currentKey] = true; }
      else if (v === '') { fields[currentKey] = []; }
      else { fields[currentKey] = v.replace(/^["']|["']$/g, ''); }
      continue;
    }
    // Continuation: indented lines always; column-0 lines only while inside a
    // block scalar (some sources put the first scalar line at column 0).
    var dm = line.match(/^\s+.+$/);
    if ((dm || inBlockScalar) && currentKey && typeof fields[currentKey] === 'string') {
      fields[currentKey] += ' ' + (dm ? dm[0].replace(/^\s+/, '') : line).replace(/^["']|["']$/g, '');
    }
  }
  return fields;
}

// --- OpenCode → Claude Code frontmatter conversion ---
function convertFrontmatter(fm) {
  var r = {}, desc = fm.description || '';

  // Strip YAML block scalar indicators (>-, >, |- etc.) that got stored as literal
  if (typeof desc === 'string') {
    desc = desc.replace(/^\s*>-?\s*/g, '');
  }
  if (typeof desc === 'string' && desc.indexOf('\n') !== -1) {
    desc = desc.split('\n').map(function (l) { return l.replace(/^[\s]+/g, ''); }).join(' ').replace(/\s+/g, ' ').trim();
  }
  if (fm['argument-hint']) { desc = 'Hint: ' + fm['argument-hint'] + '. ' + desc; }
  if (fm.trigger) { desc += ' Trigger: ' + fm.trigger; }

  r.name = fm.name || '';
  r.description = desc;
  r.disable_model_invocation = typeof fm.disable_model_invocation === 'boolean' ? fm.disable_model_invocation : false;
  if (fm['allowed-tools']) {
    var raw = fm['allowed-tools'];
    r.allowed_tools = typeof raw === 'string'
      ? raw.split(',').map(function (t) { return t.trim(); }).filter(function (t) { return t.length > 0; })
      : (Array.isArray(raw) ? raw : []);
  }
  return r;
}

// --- Exclusion filter ---
function shouldInclude(dirPath, content, fm) {
  var firstLines = content.replace(/\r\n/g, '\n').split('\n').slice(0, 5);
  if (firstLines.some(function (l) { return l.toLowerCase().indexOf('merged into') !== -1; })) return false;
  if (fm && fm.auto_invoke === false) {
    // Claude Code has no auto_invoke concept — include these skills so they
    // appear in CATALOG.md and are available when explicitly requested.
  }
  var np = dirPath.replace(/\\/g, '/');
  if (np.indexOf('/vendor/') !== -1 || np.endsWith('/vendor')) return false;
  if (np.indexOf('/_shared/') !== -1 || np.endsWith('/_shared')) return false;
  if (!fm) return false;
  if (!fm.name || fm.name === '') return false;
  return true;
}

// --- Recursive directory copy ---
function copyDirRecursive(src, dest) {
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  for (var e of readdirSync(src)) {
    var sp = join(src, e), dp = join(dest, e);
    if (statSync(sp).isDirectory()) copyDirRecursive(sp, dp);
    else writeFileSync(dp, readFileSync(sp));
  }
}

// --- Build Claude YAML and extract body (shared) ---
function buildOutput(rawContent, fm) {
  var claudeFm = convertFrontmatter(fm);
  // Normalize CRLF first (same as parseFrontmatter). The body regex expects
  // \n; on a Windows checkout SKILL.md arrives as CRLF and `---\r\n` would
  // fail to match, silently dropping the entire body (only frontmatter
  // written to .claude/skills, and --check wrongly reports IN SYNC).
  var content = String(rawContent).replace(/\r\n/g, '\n');
  var bodyM = content.match(/^---\n[\s\S]*?\n---\n\n([\s\S]*)$/);
  var body = bodyM ? bodyM[1] : '';
  var yaml = ['name: ' + claudeFm.name, 'description: ' + claudeFm.description,
    'disable_model_invocation: ' + claudeFm.disable_model_invocation];
  if (claudeFm.allowed_tools) {
    yaml.push('allowed_tools:');
    for (var t of claudeFm.allowed_tools) yaml.push('  - ' + t);
  }
  return { yamlBlock: yaml.join('\n'), body: body, fullOutput: '---\n' + yaml.join('\n') + '\n---\n\n' + body };
}

// --- Convert a single skill ---
function convertSkill(srcDir, destDir) {
  var raw = readFileSync(join(srcDir, 'SKILL.md'), 'utf-8');
  var fm = parseFrontmatter(raw);
  if (!fm) throw new Error('Cannot convert ' + srcDir + ': no frontmatter in SKILL.md');
  if (!shouldInclude(srcDir, raw, fm)) throw new Error('Skill excluded: ' + basename(srcDir));
  var { fullOutput } = buildOutput(raw, fm);
  mkdirSync(destDir, { recursive: true });
  writeFileSync(join(destDir, 'SKILL.md'), fullOutput, 'utf-8');
  var sr = join(srcDir, 'references');
  if (existsSync(sr)) copyDirRecursive(sr, join(destDir, 'references'));
  var sa = join(srcDir, 'assets');
  if (existsSync(sa)) copyDirRecursive(sa, join(destDir, 'assets'));
}

// --- Update CLAUDE.md catalog between sentinels ---
function updateClaudeCatalog(content, skillsMeta) {
  var bM = '<!-- claude-skill-sync:begin -->', eM = '<!-- claude-skill-sync:end -->';
  var bi = content.indexOf(bM), ei = content.indexOf(eM, bi + bM.length);
  if (bi === -1 || ei === -1) {
    throw new Error('Claude.md sentinel markers not found. Add <!-- claude-skill-sync:begin --> and <!-- claude-skill-sync:end --> around the skills table section.');
  }
  var afterB = bi + bM.length, endLine = content.indexOf('\n', afterB);
  if (endLine === -1) endLine = afterB; else endLine++;

  var table = [bM, '| Skill | Descripcion |', '| ------- | ----------- |'];
  var sorted = skillsMeta.slice().sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  for (var s of sorted) {
    var desc = String(s.description || '');
    var d = desc.substring(0, 60);
    table.push('| ' + s.name + ' | ' + d + ' |');
  }
  table.push(eM);
  // Replace everything between (and including) the sentinel markers with the new table
  return content.substring(0, bi) + table.join('\n') + '\n' + content.substring(ei + eM.length);
}

// --- CLI entry point ---
function cliMain(argv) {
  var dryRun = false, checkMode = false;
  var srcDir, destDir, projectRoot;

  // Defaults from __dirname (assets/ is at .opencode/skills/skill-sync/assets)
  srcDir = join(__dirname, '..', '..');
  projectRoot = join(__dirname, '..', '..', '..', '..');
  destDir = join(projectRoot, '.claude', 'skills');

  for (var i = 2; i < argv.length; i++) {
    switch (argv[i]) {
      case '--dry-run': dryRun = true; break;
      case '--check': checkMode = true; break;
      case '--src': srcDir = argv[++i] || ''; break;
      case '--dest': destDir = argv[++i] || ''; break;
      default: console.error('Unknown flag: ' + argv[i]); return 1;
    }
  }

  if (!existsSync(srcDir)) { console.error('Source not found: ' + srcDir); return 1; }

  var skillDirs = readdirSync(srcDir).filter(function (d) { return existsSync(join(srcDir, d, 'SKILL.md')); });
  var processed = [], wouldUpdate = [];

  for (var dir of skillDirs) {
    var skillPath = join(srcDir, dir);
    var content = readFileSync(join(skillPath, 'SKILL.md'), 'utf-8');
    var fm = parseFrontmatter(content);
    if (!fm || !shouldInclude(skillPath, content, fm)) continue;
    var { fullOutput: expectedOutput } = buildOutput(content, fm);

    if (checkMode) {
      var destPath = join(destDir, dir, 'SKILL.md');
      if (existsSync(destPath)) {
        // Normalize CRLF on Windows checkouts: git stores LF (text=auto), so
        // byte-exact comparison would always report OUT OF SYNC on win32.
        var existing = readFileSync(destPath, 'utf-8').replace(/\r\n/g, '\n');
        if (existing !== expectedOutput) wouldUpdate.push(dir);
      } else {
        wouldUpdate.push(dir);
      }
    }

    processed.push({ name: dir, meta: convertFrontmatter(fm) });
  }

  if (checkMode) {
    if (wouldUpdate.length === 0) { console.log('IN SYNC'); return 0; }
    console.log('OUT OF SYNC: ' + wouldUpdate.length + ' diffs');
    for (var d of wouldUpdate) console.log('  - ' + d);
    return 1;
  }

  if (dryRun) {
    for (var p of processed) console.error('WOULD UPDATE: ' + p.name);
    console.error('Total: ' + processed.length + ' skills, ' + processed.length + ' would update');
    return 0;
  }

  // Full sync — write files
  for (var p of processed) convertSkill(join(srcDir, p.name), join(destDir, p.name));

  // Update catalog (separate file from CLAUDE.md)
  var catalogPath = join(projectRoot, '.claude', 'skills', 'CATALOG.md');
  var catalogLines = [
    '<!-- claude-skill-sync:begin -->',
    '| Skill | Descripcion |',
    '| ------- | ----------- |',
  ];
  var skMeta = processed.slice().sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  for (var sk of skMeta) {
    var dsc = String(sk.meta.description || '');
    catalogLines.push('| ' + sk.name + ' | ' + dsc.substring(0, 60) + ' |');
  }
  catalogLines.push('<!-- claude-skill-sync:end -->');
  writeFileSync(catalogPath, catalogLines.join('\n') + '\n', 'utf-8');

  console.error('Synced ' + processed.length + ' skills to ' + destDir);
  return 0;
}

// Entry point: run only when executed directly, not when imported by tests.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = cliMain(process.argv);
}

export { parseFrontmatter, convertFrontmatter, shouldInclude, convertSkill, updateClaudeCatalog, cliMain };