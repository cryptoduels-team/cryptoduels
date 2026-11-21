#!/usr/bin/env node
/**
 * Coordinator parity gate — compiled VRFCoordinator ⇄ committed Saigon deploy artifact.
 *
 * The coordinator is non-upgradeable: once it is live, its face is frozen until a
 * redeploy. Source changes (a new guard, a renamed entry point) therefore do NOT
 * reach the running contract — the vault would call selectors the live
 * coordinator does not dispatch. `check:abi-parity` compares hand-maintained
 * consumers against the vault; nothing compared the coordinator source against
 * the committed deploy artifact.
 *
 * The gate compiles the contracts (incremental hardhat) and compares the
 * function + error selectors of:
 *
 *   1. the compiled artifact `contracts/artifacts/contracts/VRFCoordinator.sol/VRFCoordinator.json`;
 *   2. the committed deploy artifact `contracts/deployments/saigon/VRFCoordinator.json`.
 *
 * Any difference is RED unless it is exactly the set recorded in the dated
 * baseline `scripts/baselines/coordinator-parity.json` (the known live drift,
 * redeploy deferred to the director). New drift, or a baseline entry that no
 * longer applies, is RED and points at the redeploy runbook.
 *
 * Usage:
 *   node scripts/check-coordinator-parity.mjs                    # gate
 *   node scripts/check-coordinator-parity.mjs --update --reason "why"
 *   node scripts/check-coordinator-parity.mjs --help
 *
 * Exit codes: 0 parity (clean, or drift limited to the dated baseline) ·
 *             1 new drift or stale baseline · 2 unusable input.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { keccak256, toBytes } from 'viem';
import { isMain } from './lib/is-main.mjs';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE_ARTIFACT =
  'contracts/artifacts/contracts/VRFCoordinator.sol/VRFCoordinator.json';
export const DEPLOY_ARTIFACT = 'contracts/deployments/saigon/VRFCoordinator.json';
export const BASELINE_PATH = 'scripts/baselines/coordinator-parity.json';
export const RUNBOOK = 'docs/runbooks/vrf-coordinator-deploy.md';
/** Incremental by construction — hardhat skips what is already compiled. */
export const COMPILE_CMD = 'pnpm --filter @cryptoduels/contracts exec hardhat compile';
const SELECTOR_RE = /^0x[0-9a-f]{8}$/;

// ──────────────────────────────────────────────────────────────────
// Pure comparison logic (exported for the test file)
// ──────────────────────────────────────────────────────────────────

/** ABI type of one parameter; tuples expand recursively. */
function canonicalParamType(param) {
  const type = param?.type ?? '';
  if (!type.startsWith('tuple')) return type;
  const inner = (param.components ?? []).map(canonicalParamType).join(',');
  return `(${inner})${type.slice('tuple'.length)}`;
}

/** Canonical signature `name(types)` of a function or error item, or null. */
export function selectorSignature(item) {
  const kind = item?.type;
  if ((kind !== 'function' && kind !== 'error') || !item.name) return null;
  const args = (item.inputs ?? []).map(canonicalParamType).join(',');
  return `${item.name}(${args})`;
}

/** First 4 bytes of keccak256 of a canonical signature. */
export function selectorFor(signature) {
  return `0x${keccak256(toBytes(signature)).slice(2, 10)}`;
}

/**
 * Function + error selectors of an ABI, sorted by selector.
 * Returns `{ selectors, signatures }` — `signatures` is parallel to `selectors`.
 */
export function selectorsFromAbi(abi) {
  const bySelector = new Map();
  for (const item of abi) {
    const signature = selectorSignature(item);
    if (signature === null) continue;
    bySelector.set(selectorFor(signature), signature);
  }
  const selectors = [...bySelector.keys()].sort();
  return { selectors, signatures: selectors.map((selector) => bySelector.get(selector)) };
}

/** Selectors present on exactly one side. */
export function diffSelectors(source, artifact) {
  const sourceSet = new Set(source.selectors);
  const artifactSet = new Set(artifact.selectors);
  const pick = (side, other) =>
    side.selectors
      .filter((selector) => !other.has(selector))
      .map((selector) => ({
        selector,
        signature: side.signatures[side.selectors.indexOf(selector)],
      }));
  return {
    sourceOnly: pick(source, artifactSet),
    artifactOnly: pick(artifact, sourceSet),
  };
}

/** Selector sets of a parsed baseline. */
export function baselineSelectors(baseline) {
  const entry = (text) => {
    const selector = String(text).slice(0, 10);
    if (!SELECTOR_RE.test(selector)) {
      throw new Error(`baseline entry "${text}" has no 4-byte 0x selector`);
    }
    return selector;
  };
  return {
    sourceOnly: baseline.diff.sourceOnly.map(entry),
    artifactOnly: baseline.diff.artifactOnly.map(entry),
  };
}

/** Parse + validate a baseline file body; throws with an actionable message. */
export function parseBaseline(raw, sourceLabel) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${sourceLabel} is not valid JSON: ${err.message}`);
  }
  if (
    !parsed?.diff ||
    !Array.isArray(parsed.diff.sourceOnly) ||
    !Array.isArray(parsed.diff.artifactOnly)
  ) {
    throw new Error(
      `${sourceLabel} has no "diff" array — regenerate it with --update --reason "..."`,
    );
  }
  const blankReason = typeof parsed.reason !== 'string' || parsed.reason.trim() === '';
  if (blankReason || typeof parsed.date !== 'string') {
    throw new Error(
      `${sourceLabel} is missing "reason" or "date" — regenerate it with --update --reason "..."`,
    );
  }
  const baseline = {
    contract: parsed.contract ?? 'VRFCoordinator',
    artifact: parsed.artifact ?? DEPLOY_ARTIFACT,
    reason: parsed.reason,
    date: parsed.date,
    diff: { sourceOnly: parsed.diff.sourceOnly, artifactOnly: parsed.diff.artifactOnly },
  };
  baselineSelectors(baseline); // reject malformed entries here, not at comparison time
  return baseline;
}

/** Build the baseline payload from the current diff. Pure. */
export function buildBaseline(input) {
  const entry = (x) => `${x.selector} ${x.signature}`;
  return {
    contract: 'VRFCoordinator',
    artifact: DEPLOY_ARTIFACT,
    reason: input.reason,
    date: input.date,
    diff: {
      sourceOnly: input.diff.sourceOnly.map(entry),
      artifactOnly: input.diff.artifactOnly.map(entry),
    },
  };
}

/**
 * Classify the current diff against the baseline, matched per side.
 * - clean: no diff at all.
 * - known-drift: the diff is exactly what the dated baseline records, per side.
 * - new-drift: a selector on a diff side with no baseline entry on that side (side flips count).
 * - stale-baseline: a baseline entry no longer applies on its side (partial matches are stale too).
 */
export function evaluateParity({ source, artifact, baseline }) {
  const { sourceOnly, artifactOnly } = diffSelectors(source, artifact);
  const recorded = baseline ? baselineSelectors(baseline) : { sourceOnly: [], artifactOnly: [] };
  const recordedSource = new Set(recorded.sourceOnly);
  const recordedArtifact = new Set(recorded.artifactOnly);
  const currentSource = new Set(sourceOnly.map((x) => x.selector));
  const currentArtifact = new Set(artifactOnly.map((x) => x.selector));
  const unexpected = [
    ...sourceOnly.filter((x) => !recordedSource.has(x.selector)),
    ...artifactOnly.filter((x) => !recordedArtifact.has(x.selector)),
  ]
    .map((x) => x.selector)
    .sort();
  const stale = [
    ...recorded.sourceOnly.filter((s) => !currentSource.has(s)),
    ...recorded.artifactOnly.filter((s) => !currentArtifact.has(s)),
  ].sort();

  let status;
  if (unexpected.length > 0) status = 'new-drift';
  else if (stale.length > 0) status = 'stale-baseline';
  else status = currentSource.size + currentArtifact.size === 0 ? 'clean' : 'known-drift';

  return { status, sourceOnly, artifactOnly, unexpected, stale };
}

// ──────────────────────────────────────────────────────────────────
// CLI plumbing
// ──────────────────────────────────────────────────────────────────

export function parseUpdateArgs(argv) {
  const update = argv.includes('--update');
  const flag = argv.indexOf('--reason');
  const reason = update && flag !== -1 && flag + 1 < argv.length ? argv[flag + 1] : null;
  return { update, reason };
}

/** Refusal message when --update is used without a non-blank --reason, or null. */
export function validateUpdateArgs(argv) {
  const { update, reason } = parseUpdateArgs(argv);
  if (!update || (typeof reason === 'string' && reason.trim() !== '')) return null;
  return (
    '--update requires --reason "..." (non-empty) — a baseline without a reason and a date ' +
    'would re-authorise any drift silently.'
  );
}

const HELP = `Coordinator parity gate — compiled VRFCoordinator ⇄ committed Saigon deploy artifact.

Usage:
  node scripts/check-coordinator-parity.mjs                    # gate
  node scripts/check-coordinator-parity.mjs --update --reason "why the drift is tolerated"
  node scripts/check-coordinator-parity.mjs --help

The gate compiles the contracts (incremental) and compares function + error
selectors of the compiled artifact against ${DEPLOY_ARTIFACT}. Any
difference is RED unless it is exactly the set recorded in the dated baseline
${BASELINE_PATH}. New drift or a stale baseline entry fails the gate.

--update  rewrite the baseline from the current diff (requires --reason).
          Run it after redeploying the coordinator (see ${RUNBOOK}).

Exit codes: 0 parity · 1 new drift or stale baseline · 2 unusable input.`;

/** Incremental compile of the contracts package. Throws on failure. */
export function compileContracts() {
  const result = spawnSync(COMPILE_CMD, { shell: true, cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.status !== 0) {
    throw new Error(`compile step failed (exit ${result.status ?? 'unknown'}): ${COMPILE_CMD}`);
  }
}

/** ABI of a compiled or committed artifact; throws with an actionable message. */
function readAbi(path) {
  const absolute = join(REPO_ROOT, path);
  if (!existsSync(absolute)) {
    throw new Error(
      `${path} is missing — ${
        path === SOURCE_ARTIFACT ? `run: ${COMPILE_CMD}` : 'restore the committed deploy artifact'
      }`,
    );
  }
  const artifact = JSON.parse(readFileSync(absolute, 'utf8'));
  if (!Array.isArray(artifact.abi))
    throw new Error(`${path} has no "abi" array — recompile the contracts`);
  return artifact.abi;
}

function readBaseline() {
  const absolute = join(REPO_ROOT, BASELINE_PATH);
  if (!existsSync(absolute)) return null;
  return parseBaseline(readFileSync(absolute, 'utf8'), BASELINE_PATH);
}

function writeBaseline(source, artifact, reason) {
  const { sourceOnly, artifactOnly } = diffSelectors(source, artifact);
  const payload = buildBaseline({
    reason,
    date: new Date().toISOString().slice(0, 10),
    diff: { sourceOnly, artifactOnly },
  });
  const absolute = join(REPO_ROOT, BASELINE_PATH);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Baseline written: ${relative(REPO_ROOT, absolute).replace(/\\/g, '/')}`);
  console.log(`  reason: ${reason}`);
  console.log(`  sourceOnly (${sourceOnly.length}):`);
  for (const entry of sourceOnly) console.log(`    + ${entry.selector} ${entry.signature}`);
  console.log(`  artifactOnly (${artifactOnly.length}):`);
  for (const entry of artifactOnly) console.log(`    - ${entry.selector} ${entry.signature}`);
  if (sourceOnly.length === 0 && artifactOnly.length === 0) {
    console.log('  (no drift — the baseline records a clean parity)');
  }
  return 0;
}

/** One table over the union of both selector sets. */
function printTable(source, artifact, verdict, baseline) {
  const bySelector = new Map();
  for (const entry of [...verdict.sourceOnly, ...verdict.artifactOnly]) {
    bySelector.set(entry.selector, entry.signature);
  }
  const all = new Set([...source, ...artifact]);
  const rows = [...all].sort().map((selector) => {
    let note = '';
    if (verdict.unexpected.includes(selector)) note = 'NEW - not in baseline';
    else if (verdict.stale.includes(selector)) note = 'baseline entry no longer applies';
    else if (source.has(selector) !== artifact.has(selector) && baseline)
      note = `baseline ${baseline.date}`;
    return [
      selector,
      bySelector.get(selector) ?? '(in both sets)',
      source.has(selector) ? 'yes' : '  -  ',
      artifact.has(selector) ? 'yes' : '  -  ',
      note,
    ];
  });
  // Dynamic width: the longest real signature (fulfillRandomSeed is 57 chars) must never be clipped.
  const widths = [10, Math.max(44, ...rows.map((row) => row[1].length)), 8, 8, 36];
  console.log(
    `  ${rows
      .map((row) =>
        row
          .map((cell, i) => cell.padEnd(widths[i], ' '))
          .join('  ')
          .trimEnd(),
      )
      .join('\n  ')}`,
  );
  console.log(
    `  (columns: SELECTOR  SIGNATURE  COMPILED  DEPLOYED  NOTE — union of ${all.size} selectors)`,
  );
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(HELP);
    return 0;
  }
  const updateError = validateUpdateArgs(argv);
  if (updateError !== null) {
    console.error(updateError);
    return 2;
  }

  compileContracts();
  const source = selectorsFromAbi(readAbi(SOURCE_ARTIFACT));
  const artifact = selectorsFromAbi(readAbi(DEPLOY_ARTIFACT));

  const { update, reason } = parseUpdateArgs(argv);
  if (update) return writeBaseline(source, artifact, reason);

  const baseline = readBaseline();
  const verdict = evaluateParity({ source, artifact, baseline });
  console.log(`Coordinator parity gate — compiled VRFCoordinator ⇄ ${DEPLOY_ARTIFACT}`);
  console.log(
    `Compiled selectors: ${source.selectors.length} · Deployed selectors: ${artifact.selectors.length}`,
  );
  printTable(new Set(source.selectors), new Set(artifact.selectors), verdict, baseline);
  console.log('');

  if (verdict.status === 'clean') {
    console.log('OK: compiled and deployed selector sets match exactly.');
    return 0;
  }
  if (verdict.status === 'known-drift' && baseline) {
    console.log(
      `OK: drift limited to the dated baseline (${verdict.sourceOnly.length + verdict.artifactOnly.length} selectors, recorded ${baseline.date}).\n` +
        `Reason: ${baseline.reason}\nRunbook: ${RUNBOOK}`,
    );
    return 0;
  }
  const lines = [
    verdict.status === 'stale-baseline'
      ? `DRIFT: the baseline records drift that no longer exists (${verdict.stale.length} stale entr${verdict.stale.length === 1 ? 'y' : 'ies'}).`
      : `DRIFT: ${verdict.unexpected.length} selector(s) drift beyond what the baseline records:`,
  ];
  for (const entry of [...verdict.sourceOnly, ...verdict.artifactOnly]) {
    const side = verdict.sourceOnly.includes(entry) ? 'compiled only' : 'deployed only';
    const flagged = verdict.unexpected.includes(entry.selector);
    lines.push(
      `  ${flagged ? '+' : ' '} ${entry.selector} ${entry.signature}  (${side}${flagged ? ', not in baseline' : ''})`,
    );
  }
  if (verdict.stale.length > 0) lines.push(`  stale baseline entries: ${verdict.stale.join(', ')}`);
  lines.push(
    '',
    `Fix: redeploy the coordinator per ${RUNBOOK}`,
    'then refresh the baseline with: node scripts/check-coordinator-parity.mjs --update --reason "..."',
  );
  console.error(lines.join('\n'));
  return 1;
}

// Run only when invoked directly, not when imported by the test file.
if (isMain(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`check-coordinator-parity: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 2;
  }
}
