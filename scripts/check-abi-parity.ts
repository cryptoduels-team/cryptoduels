#!/usr/bin/env -S node --import tsx
/**
 * ABI parity gate — worker, shared and frontend `vaultAbi` ⇄ CryptoDuelsVault.
 *
 * `apps/worker/src/operator/abi.ts` holds a HAND-EXTRACTED subset of the vault
 * ABI. That hand extraction is how a deleted function kept being called in
 * production: `resolveFallback` was removed in d0f73ea4 (#1461) in favour of
 * `announceFallback`/`executeFallback` (commit-to-future-block), and the worker
 * still declared and called it. No test caught it because every reaper test
 * mocks the creator, so nothing ever compared the worker's ABI with the
 * compiled contract.
 *
 * This gate compares canonical signatures (kind + name + input types) of every
 * worker item against the contract ABI, read from — in order of preference:
 *
 *   1. the compiled artifact (fresh; requires `hardhat compile`);
 *   2. the committed snapshot `contracts/abi/vault-abi.signatures.json`
 *      (present on a clean checkout, so worker-only PRs are gated too).
 *
 * When both sources exist they MUST agree; that is what keeps the snapshot from
 * silently rotting into a lie.
 *
 * The worker ABI is intentionally a SUBSET, so only worker items missing from
 * the contract are drift. Extra contract items are reported as information.
 *
 * Exit codes: 0 clean · 1 drift · 2 no usable source (fail-closed).
 *
 * Usage:
 *   pnpm run check:abi-parity            # gate
 *   pnpm run check:abi-parity -- --json  # machine-readable
 *   pnpm run abi:snapshot                # regenerate the snapshot (needs compile)
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { vaultAbi as webVaultAbi } from '../apps/web/src/contracts/vault-abi.js';
import { DUEL_FIELD, DUEL_FIELD_NAMES, vaultAbi } from '../apps/worker/src/operator/abi.js';
import {
  VAULT_DUELS_FRAGMENT,
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_LEFT_EVENT_FRAGMENT,
  VAULT_QUEUE_READ_FRAGMENTS,
  VAULT_QUEUE_WRITE_FRAGMENTS,
} from '../packages/shared/src/constants/vault-abi.js';

/**
 * The shared package publishes ABI fragments that the frontend and the worker
 * both consume. Nothing compared them against the contract before, so a renamed
 * intent function or a changed `payable` would have shipped as a runtime revert
 * in the player's face. Same gate, second subject.
 */
export const SHARED_ABI_FRAGMENTS: readonly AbiItemLike[] = [
  // `duels` was never compared here, which is how its output list fell two fields
  // behind the struct without anyone noticing. Comparing signatures would not have
  // caught that on its own — the signature is `duels(uint256)` either way — but it
  // does stop the worse case, a renamed function or a changed mutability.
  VAULT_DUELS_FRAGMENT,
  ...VAULT_QUEUE_READ_FRAGMENTS,
  ...VAULT_QUEUE_WRITE_FRAGMENTS,
  VAULT_QUEUE_ENTERED_EVENT_FRAGMENT,
  VAULT_QUEUE_LEFT_EVENT_FRAGMENT,
];
export const SHARED_ABI_PATH = 'packages/shared/src/constants/vault-abi.ts';
/**
 * The frontend's own ABI subset.
 *
 * It was the one consumer nobody was checking: the gate validated the worker and
 * the shared fragments, while `apps/web` decodes `DuelResolved` straight from its
 * own file to show a player their money. A stale or invented entry there shipped
 * green. It is now a third consumer, and it is read directly because it is composed
 * from the shared fragments — checking those alone would not catch an item the web
 * file adds for itself.
 */
export const WEB_ABI_PATH = 'apps/web/src/contracts/vault-abi.ts';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ARTIFACT_PATH =
  'contracts/artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json';
export const SNAPSHOT_PATH = 'contracts/abi/vault-abi.signatures.json';
export const WORKER_ABI_PATH = 'apps/worker/src/operator/abi.ts';
export const CONTRACT_NAME = 'CryptoDuelsVault';

/** ABI parameter shape — only what the signature needs. */
export interface AbiParamLike {
  readonly type: string;
  readonly components?: readonly AbiParamLike[];
}

/** ABI item shape — only what the signature needs. */
export interface AbiItemLike {
  readonly type?: string;
  readonly name?: string;
  readonly inputs?: readonly AbiParamLike[];
  /**
   * Return types. Part of the parity contract for consumers that read a struct
   * positionally — which the worker does, by index. Before this existed, adding or
   * reordering a getter's outputs left the signature untouched and the gate silent.
   */
  readonly outputs?: readonly AbiParamLike[];
}

/** Committed signature snapshot — the fail-closed source of truth on a clean tree. */
export interface VaultAbiSnapshot {
  readonly contract: string;
  readonly source: string;
  readonly note?: string;
  readonly signatures: readonly string[];
}

export interface DriftReport {
  readonly workerCount: number;
  readonly contractCount: number;
  /** Worker signatures that do not exist in the contract ABI. Empty means clean. */
  readonly missing: readonly string[];
}

const SIGNATURE_KINDS = new Set(['function', 'event', 'error']);

/** Canonical ABI type of one parameter; tuples expand recursively. */
export function canonicalParamType(param: AbiParamLike): string {
  const type = param.type ?? '';
  if (!type.startsWith('tuple')) return type;
  const inner = (param.components ?? []).map(canonicalParamType).join(',');
  return `(${inner})${type.slice('tuple'.length)}`;
}

/**
 * Canonical signature of an ABI item, or null when the item has none
 * (constructor, receive, fallback, or a nameless entry).
 */
export function canonicalSignature(item: AbiItemLike): string | null {
  const kind = item.type;
  if (!kind || !SIGNATURE_KINDS.has(kind) || !item.name) return null;
  const args = (item.inputs ?? []).map(canonicalParamType).join(',');
  const base = `${kind}:${item.name}(${args})`;
  // Only functions have a return shape worth pinning. A consumer that calls a
  // getter and reads field 11 by position is broken by a 12th field appearing just
  // as surely as by the 11th changing type, and the input signature cannot tell.
  if (kind !== 'function') return base;
  const returns = (item.outputs ?? []).map(canonicalParamType).join(',');
  return `${base}->(${returns})`;
}

/** Sorted, de-duplicated canonical signatures of an ABI. */
export function abiSignatures(abi: readonly AbiItemLike[]): string[] {
  const out = new Set<string>();
  for (const item of abi) {
    const signature = canonicalSignature(item);
    if (signature !== null) out.add(signature);
  }
  return [...out].sort();
}

/** Worker signatures absent from the contract ABI. Pure — no I/O. */
export function computeDrift(
  workerAbi: readonly AbiItemLike[],
  contractSignatures: readonly string[],
): DriftReport {
  const worker = abiSignatures(workerAbi);
  const contract = new Set(contractSignatures);
  return {
    workerCount: worker.length,
    contractCount: contract.size,
    missing: worker.filter((signature) => !contract.has(signature)),
  };
}

/**
 * Does the worker's positional view of `duels()` still match the contract?
 *
 * The ABI signature cannot answer this: `duels()` returns a tuple of types, and two
 * `uint256` fields swap places without changing it. The names do, and Solidity emits
 * them in the artifact. So the only way to know that `DUEL_FIELD.AMOUNT` still means
 * "amount" is to read the name at that index.
 *
 * Returns one message per mismatched field, naming where the value actually lives
 * now — a shifted struct is a debugging session otherwise.
 */
export function duelFieldDrift(
  duelOutputs: readonly { readonly name?: string }[] | undefined,
): readonly string[] {
  if (!duelOutputs) return ['duels() outputs are missing from the artifact'];
  const problems: string[] = [];
  for (const key of Object.keys(DUEL_FIELD) as (keyof typeof DUEL_FIELD)[]) {
    const index = DUEL_FIELD[key];
    const expected = DUEL_FIELD_NAMES[key];
    const actual = duelOutputs[index]?.name;
    if (actual !== expected) {
      const where = duelOutputs.findIndex((o) => o.name === expected);
      problems.push(
        `DUEL_FIELD.${key} is ${index} but the contract calls that "${actual ?? '(absent)'}"` +
          (where === -1 ? ' and has no field named that' : ` — "${expected}" now sits at ${where}`),
      );
    }
  }
  return problems;
}

/** Build the snapshot payload from an ABI. Pure. */
export function buildSnapshot(abi: readonly AbiItemLike[]): VaultAbiSnapshot {
  return {
    contract: CONTRACT_NAME,
    source: ARTIFACT_PATH,
    note: 'Generated by `pnpm run abi:snapshot`. Do not edit by hand — the gate compares this against the compiled artifact and against the worker vaultAbi.',
    signatures: abiSignatures(abi),
  };
}

/** Parse + validate a snapshot file body; throws with an actionable message. */
export function parseSnapshot(raw: string, sourceLabel: string): VaultAbiSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${sourceLabel} is not valid JSON: ${(err as Error).message}`);
  }
  const candidate = parsed as Partial<VaultAbiSnapshot>;
  if (!Array.isArray(candidate.signatures)) {
    throw new Error(
      `${sourceLabel} has no "signatures" array — regenerate it with \`pnpm run abi:snapshot\`.`,
    );
  }
  for (const signature of candidate.signatures) {
    if (typeof signature !== 'string') {
      throw new Error(`${sourceLabel} contains a non-string signature entry.`);
    }
  }
  return {
    contract: candidate.contract ?? CONTRACT_NAME,
    source: candidate.source ?? ARTIFACT_PATH,
    note: candidate.note,
    signatures: candidate.signatures,
  };
}

/** Signatures present in the snapshot but absent from the freshly compiled artifact. */
export function snapshotVsArtifact(
  snapshot: readonly string[],
  artifact: readonly string[],
): { readonly stale: readonly string[]; readonly unrecorded: readonly string[] } {
  const snapshotSet = new Set(snapshot);
  const artifactSet = new Set(artifact);
  return {
    stale: snapshot.filter((signature) => !artifactSet.has(signature)),
    unrecorded: artifact.filter((signature) => !snapshotSet.has(signature)),
  };
}

// ──────────────────────────────────────────────────────────────────
// I/O
// ──────────────────────────────────────────────────────────────────

/** `duels()` outputs from the artifact, or null when it has not been compiled. */
function readDuelOutputs(): readonly { readonly name?: string }[] | null {
  const absolute = resolve(REPO_ROOT, ARTIFACT_PATH);
  if (!existsSync(absolute)) return null;
  try {
    const artifact = JSON.parse(readFileSync(absolute, 'utf8')) as { abi?: AbiItemLike[] };
    const duels = (artifact.abi ?? []).find((x) => x.type === 'function' && x.name === 'duels');
    return duels?.outputs ?? null;
  } catch {
    return null;
  }
}

interface LoadedSources {
  readonly artifactSignatures: string[] | null;
  readonly snapshot: VaultAbiSnapshot | null;
  readonly artifactLabel: string;
  readonly snapshotLabel: string;
}

function readArtifactSignatures(): string[] | null {
  const absolute = resolve(REPO_ROOT, ARTIFACT_PATH);
  if (!existsSync(absolute)) return null;
  const artifact = JSON.parse(readFileSync(absolute, 'utf8')) as { abi?: AbiItemLike[] };
  if (!Array.isArray(artifact.abi)) {
    throw new Error(`${ARTIFACT_PATH} has no "abi" array — recompile the contracts.`);
  }
  return abiSignatures(artifact.abi);
}

function readSnapshot(): VaultAbiSnapshot | null {
  const absolute = resolve(REPO_ROOT, SNAPSHOT_PATH);
  if (!existsSync(absolute)) return null;
  return parseSnapshot(readFileSync(absolute, 'utf8'), SNAPSHOT_PATH);
}

function loadSources(): LoadedSources {
  return {
    artifactSignatures: readArtifactSignatures(),
    snapshot: readSnapshot(),
    artifactLabel: ARTIFACT_PATH,
    snapshotLabel: SNAPSHOT_PATH,
  };
}

// ──────────────────────────────────────────────────────────────────
// CLI
// ──────────────────────────────────────────────────────────────────

const MISSING_SOURCE_HINT =
  'No usable contract source. Compile the contracts (`pnpm --filter contracts run compile`) ' +
  'or restore the committed snapshot (`pnpm run abi:snapshot`) — this gate never skips silently.';

/** Regenerate the committed snapshot from the compiled artifact. */
function writeSnapshot(): number {
  const signatures = readArtifactSignatures();
  if (signatures === null) {
    process.stderr.write(`abi-snapshot: ${ARTIFACT_PATH} not found. ${MISSING_SOURCE_HINT}\n`);
    return 2;
  }
  const absolute = resolve(REPO_ROOT, SNAPSHOT_PATH);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(
    absolute,
    `${JSON.stringify(buildSnapshot(abiFromSignatures(signatures)), null, 2)}\n`,
  );
  process.stdout.write(
    `abi-snapshot: wrote ${signatures.length} signatures to ${relative(REPO_ROOT, absolute).replace(/\\/g, '/')}\n`,
  );
  return 0;
}

/**
 * Rebuild a minimal ABI item list from canonical signatures.
 *
 * The snapshot stores signatures, not items, so regeneration must round-trip
 * through this helper before `buildSnapshot` — which keeps the generated file
 * byte-stable regardless of the artifact's item ordering.
 */
export function abiFromSignatures(signatures: readonly string[]): AbiItemLike[] {
  return signatures.map((signature) => {
    // Split the return shape off first. The input list is parenthesised and may
    // contain tuple types, so one regex over the whole string is a trap.
    const arrow = signature.indexOf('->(');
    const callPart = arrow === -1 ? signature : signature.slice(0, arrow);
    const returnPart = arrow === -1 ? null : signature.slice(arrow + 3, -1);

    const match = /^(function|event|error):([^()]+)\((.*)\)$/.exec(callPart);
    if (match === null) throw new Error(`abi-snapshot: unparsable signature "${signature}"`);
    const [, kind, name, args] = match;

    const split = (raw: string | null): { type: string }[] =>
      raw === null || raw === '' ? [] : raw.split(',').map((type) => ({ type }));

    return {
      type: kind,
      name,
      inputs: split(args),
      ...(returnPart === null ? {} : { outputs: split(returnPart) }),
    };
  });
}

function main(): number {
  const argv = process.argv.slice(2);
  if (argv.includes('--write') || argv.includes('--snapshot')) return writeSnapshot();

  const asJson = argv.includes('--json');
  const { artifactSignatures, snapshot } = loadSources();
  // Only the artifact carries output names. With no artifact we say so instead of
  // reporting a clean positional check we did not perform.
  const duelOutputs = readDuelOutputs();
  const fieldDrift = duelOutputs === null ? null : duelFieldDrift(duelOutputs);

  if (artifactSignatures === null && snapshot === null) {
    process.stderr.write(`check-abi-parity: ${MISSING_SOURCE_HINT}\n`);
    return 2;
  }

  const drift = computeDrift(vaultAbi, artifactSignatures ?? snapshot?.signatures ?? []);
  const sharedDrift = computeDrift(
    SHARED_ABI_FRAGMENTS,
    artifactSignatures ?? snapshot?.signatures ?? [],
  );
  const webDrift = computeDrift(
    webVaultAbi as unknown as AbiItemLike[],
    artifactSignatures ?? snapshot?.signatures ?? [],
  );
  const usedArtifact = artifactSignatures !== null;
  const sourceLabel = usedArtifact ? ARTIFACT_PATH : `${SNAPSHOT_PATH} (snapshot)`;

  // Snapshot freshness: only checkable when the artifact is available, i.e.
  // right after a compile. A snapshot that disagrees with the artifact is a
  // gate defect in its own right — it would hide real drift on worker-only PRs.
  const freshness =
    usedArtifact && snapshot !== null
      ? snapshotVsArtifact(snapshot.signatures, artifactSignatures)
      : null;
  const snapshotStale =
    freshness !== null && (freshness.stale.length > 0 || freshness.unrecorded.length > 0);

  if (asJson) {
    process.stdout.write(
      `${JSON.stringify({ source: sourceLabel, drift, sharedDrift, webDrift, freshness, fieldDrift, clean: drift.missing.length === 0 && sharedDrift.missing.length === 0 && webDrift.missing.length === 0 && !snapshotStale && (fieldDrift === null || fieldDrift.length === 0) }, null, 2)}\n`,
    );
  } else {
    process.stdout.write(
      [
        `ABI parity gate — worker + shared + web ABI ⇄ ${CONTRACT_NAME}`,
        `Source: ${sourceLabel}`,
        `Worker signatures: ${drift.workerCount} · Shared fragments: ${sharedDrift.workerCount} · Web signatures: ${webDrift.workerCount} · Contract signatures: ${drift.contractCount}`,
        '',
      ].join('\n'),
    );
    if (fieldDrift !== null && fieldDrift.length > 0) {
      process.stderr.write(
        [
          `DRIFT: ${fieldDrift.length} duels() field(s) no longer sit where the worker reads them:`,
          ...fieldDrift.map((line) => `  - ${line}`),
          '',
          'The worker reads this struct by index. Update DUEL_FIELD (and any consumer)',
          'or the field it now points at will be read as something else, silently.',
          '',
        ].join('\n'),
      );
    } else if (fieldDrift === null) {
      process.stdout.write('duels() field order: not checked (artifact not compiled)\n');
    }

    if (sharedDrift.missing.length > 0) {
      process.stderr.write(
        [
          `DRIFT: ${sharedDrift.missing.length} shared ABI fragment(s) do not exist in the contract:`,
          ...sharedDrift.missing.map((signature) => `  - ${signature}`),
          '',
          `The frontend or the worker would call or decode something the vault does not expose.`,
          `Fix ${SHARED_ABI_PATH} to mirror the contract (a changed \`payable\` also counts).`,
          '',
        ].join('\n'),
      );
    }
    if (webDrift.missing.length > 0) {
      process.stderr.write(
        [
          `DRIFT: ${webDrift.missing.length} web ABI item(s) do not exist in the contract:`,
          ...webDrift.missing.map((signature) => `  - ${signature}`),
          '',
          'The browser would call, or decode, something the vault does not expose —',
          'and this is the ABI that shows a player their prize.',
          `Fix ${WEB_ABI_PATH} to mirror the contract.`,
          '',
        ].join('\n'),
      );
    }
    if (drift.missing.length > 0) {
      process.stderr.write(
        [
          `DRIFT: ${drift.missing.length} worker ABI item(s) do not exist in the contract:`,
          ...drift.missing.map((signature) => `  - ${signature}`),
          '',
          `The worker would call or decode something the vault no longer exposes.`,
          `Fix ${WORKER_ABI_PATH} to mirror the contract. If the contract is the stale side,`,
          `run \`pnpm run abi:snapshot\` after \`pnpm --filter contracts run compile\`.`,
          '',
        ].join('\n'),
      );
    }
    if (snapshotStale && freshness !== null) {
      process.stderr.write(
        [
          `SNAPSHOT OUT OF DATE (${SNAPSHOT_PATH} vs compiled artifact):`,
          ...freshness.stale.map((signature) => `  - snapshot-only: ${signature}`),
          ...freshness.unrecorded.map((signature) => `  - artifact-only: ${signature}`),
          '',
          `Regenerate it: \`pnpm run abi:snapshot\`.`,
          '',
        ].join('\n'),
      );
    }
    const positionalClean = fieldDrift === null || fieldDrift.length === 0;
    if (
      drift.missing.length === 0 &&
      sharedDrift.missing.length === 0 &&
      webDrift.missing.length === 0 &&
      !snapshotStale &&
      positionalClean
    ) {
      process.stdout.write(
        'OK: every worker ABI item, shared ABI fragment and web ABI item exists in the contract.\n',
      );
    }
  }

  if (
    drift.missing.length > 0 ||
    sharedDrift.missing.length > 0 ||
    webDrift.missing.length > 0 ||
    snapshotStale ||
    (fieldDrift !== null && fieldDrift.length > 0)
  ) {
    return 1;
  }
  return 0;
}

// Run only when invoked directly, not when imported by the test file.
const entryHref = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === entryHref) {
  try {
    process.exit(main());
  } catch (err) {
    process.stderr.write(`check-abi-parity: internal error — ${(err as Error).message}\n`);
    process.exit(1);
  }
}
