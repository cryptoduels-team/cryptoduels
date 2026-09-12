#!/usr/bin/env node
// BDD assertion gate — scans Then step definitions and fails if any
// vacuous Then steps exist outside the frozen baseline.
//
// Exit 0 = all vacuous Then steps are in the baseline (ratchet allows them)
// Exit 1 = new vacuous Then steps found (must implement or add to baseline)

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const SPECS_DIR = join(ROOT, 'specs', 'step-definitions');
const BASELINE_PATH = join(ROOT, 'specs', '.bdd-assertion-baseline.json');

// ── Assertion detection ───────────────────────────────────────────────

const ASSERTING_SIGNALS = [
  'throw new Error',
  'throw new',
  'throw ',
  'expect(',
  'expect ',
  'assert(',
  'assert.',
  'assert ',
  'assertOutcome(',
  'assertValuesFromSeed(',
  'assertWinnerMatchesResolver(',
  'assertWinnerInSet(',
  'assertTiebreaker(',
  'strictEqual(',
  'deepStrictEqual(',
  'toBe(',
  'toEqual(',
  'toContain(',
  'toMatch(',
  'toBeTruthy(',
  'toBeFalsy(',
  'toBeGreaterThan(',
  'toBeLessThan(',
  'toBeNull(',
  'toBeDefined(',
];

const HELPER_CALL_SIGNALS = [
  'this.getActiveWorker()',
  'this.queue.',
  'this.duelCreatorInstance',
  'worker.matchmaking.',
  'vault.get',
  'vault.getBalance',
  'vault.getUsdcBalance',
  'vault.setPlayerInDuel',
];

function classifyBody(body) {
  const trimmed = body.trim();
  if (!trimmed || /^\s*(?:\/\*[\s\S]*?\*\/|\/\/.*)*$/.test(trimmed)) {
    return 'vacuous';
  }
  for (const signal of ASSERTING_SIGNALS) {
    if (trimmed.includes(signal)) return 'asserting';
  }
  for (const signal of HELPER_CALL_SIGNALS) {
    if (trimmed.includes(signal)) return 'asserting';
  }
  return 'vacuous';
}

// ── Scanner ───────────────────────────────────────────────────────────

function scanFile(filePath, results) {
  const content = readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  const relPath = relative(ROOT, filePath).replace(/\\/g, '/');

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Match Then( on this line — may have pattern on same line or next line(s)
    if (!/^\s*Then\s*\(/.test(line)) {
      i++;
      continue;
    }

    const lineNum = i + 1;

    // Collect the full Then(...) call — may span multiple lines
    const callStart = i;
    let parenCount = 0;
    let callEnd = i;
    let foundOpen = false;
    for (let j = i; j < Math.min(i + 20, lines.length); j++) {
      for (const ch of lines[j]) {
        if (ch === '(') {
          parenCount++;
          foundOpen = true;
        }
        if (ch === ')') parenCount--;
      }
      if (foundOpen && parenCount === 0) {
        callEnd = j;
        break;
      }
    }

    const callBlock = lines.slice(callStart, callEnd + 1).join('\n');

    // Extract pattern: regex /.../ or string '...'
    let pattern = '(unknown)';
    const regexMatch = callBlock.match(/\/((?:[^/\\]|\\.)+)\/[gimsuy]*/);
    const stringMatch = callBlock.match(/'([^']+)'/);
    if (regexMatch) {
      pattern = regexMatch[1];
    } else if (stringMatch) {
      pattern = stringMatch[1];
    }

    // Now find the function body — locate opening { and match closing }
    // Start from callStart (not callEnd) because { may be on the same line as Then(
    let braceCount = 0;
    let bodyStart = -1;
    let bodyEnd = -1;
    let foundOpenBrace = false;

    for (let j = callStart; j < Math.min(callEnd + 60, lines.length); j++) {
      for (let k = 0; k < lines[j].length; k++) {
        const ch = lines[j][k];
        if (ch === '{') {
          braceCount++;
          if (!foundOpenBrace) {
            foundOpenBrace = true;
            bodyStart = j;
          }
        } else if (ch === '}') {
          braceCount--;
          if (foundOpenBrace && braceCount === 0) {
            bodyEnd = j;
            break;
          }
        }
      }
      if (bodyEnd !== -1) break;
    }

    if (bodyStart !== -1 && bodyEnd !== -1) {
      const body = lines.slice(bodyStart, bodyEnd + 1).join('\n');
      const innerBody = body.replace(/^\s*\{/, '').replace(/\}\s*$/, '');
      const classification = classifyBody(innerBody);

      results.push({
        file: relPath,
        line: lineNum,
        pattern: pattern.substring(0, 120),
        classification,
        bodyPreview: innerBody.substring(0, 150).trim(),
      });
    } else {
      // Could not parse body — treat as needing baseline
      results.push({
        file: relPath,
        line: lineNum,
        pattern: pattern.substring(0, 120),
        classification: 'unparseable',
        bodyPreview: '(could not parse function body)',
      });
    }

    i = callEnd + 1;
  }
}

function scanStepDefinitions(dir) {
  const results = [];
  const entries = readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanStepDefinitions(fullPath));
    } else if (entry.name.endsWith('.ts') && !entry.name.startsWith('_')) {
      scanFile(fullPath, results);
    }
  }
  return results;
}

// ── Main ──────────────────────────────────────────────────────────────

function main() {
  const allSteps = scanStepDefinitions(SPECS_DIR);
  const vacuous = allSteps.filter(
    (s) => s.classification === 'vacuous' || s.classification === 'unparseable',
  );
  const unparseable = allSteps.filter((s) => s.classification === 'unparseable');
  const asserting = allSteps.filter((s) => s.classification === 'asserting');

  let baseline = [];
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf-8'));
  } catch {
    baseline = [];
  }
  const baselineSet = new Set(baseline.map((b) => `${b.file}:${b.line}`));

  // New vacuous or unparseable steps not in baseline
  const violations = [];
  for (const step of [...vacuous, ...unparseable]) {
    const key = `${step.file}:${step.line}`;
    if (!baselineSet.has(key)) {
      violations.push(step);
    }
  }

  console.log(`\nBDD Assertion Gate`);
  console.log(`  Total Then steps scanned: ${allSteps.length}`);
  console.log(`  Asserting: ${asserting.length}`);
  console.log(`  Vacuous: ${vacuous.length}`);
  console.log(`  Unparseable: ${unparseable.length}`);
  console.log(`  Baseline entries: ${baselineSet.size}`);
  console.log(`  New violations: ${violations.length}`);

  if (violations.length > 0) {
    console.log(`\nVIOLATIONS (vacuous Then steps not in baseline):`);
    for (const v of violations) {
      console.log(`  ${v.file}:${v.line}  /${v.pattern.substring(0, 80)}/`);
    }
    console.log(`\nEither implement a real assertion, or add to the baseline.`);
    process.exit(1);
  }

  console.log(`\nGate PASSED — no new vacuous Then steps.`);
  process.exit(0);
}

// ── Generate baseline mode ────────────────────────────────────────────

function generateBaseline() {
  const allSteps = scanStepDefinitions(SPECS_DIR);
  const vacuous = allSteps.filter(
    (s) => s.classification === 'vacuous' || s.classification === 'unparseable',
  );

  const baseline = vacuous.map((s) => ({
    file: s.file,
    line: s.line,
    pattern: s.pattern,
    reason: 'pre-existing-vacuous',
  }));

  writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(`Generated baseline with ${baseline.length} entries → ${BASELINE_PATH}`);
}

const args = process.argv.slice(2);
if (args.includes('--generate')) {
  generateBaseline();
} else {
  main();
}
