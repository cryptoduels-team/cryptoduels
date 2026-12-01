/**
 * Chain-read diagnostic: does the LIVE VRFCoordinator expose the same function +
 * error selectors as the committed Saigon deploy artifact, and what does the
 * current source add on top?
 *
 * Companion to scripts/check-coordinator-parity.mjs (which compares source vs
 * artifact offline): this script reads the deployed coordinator's bytecode and
 * prints a per-selector table (selector / signature / artifact / chain). Exits
 * 0 when artifact == chain for every selector, != 0 with the drift named when
 * they differ.
 *
 * Selector presence in raw bytecode is a 4-byte dispatch heuristic (PUSH4 of
 * the selector appears in the dispatcher); the ABI side is exact.
 *
 * Manual / deploy-time use — NOT wired into ci:local.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/diag-coordinator-parity.ts
 *   Optional overrides: VRF_COORDINATOR_ADDRESS=0x... SAIGON_RPC_URL=https://...
 */

import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ADDRESSES } from '@cryptoduels/shared/constants/addresses';
import { type AbiItem, type Address, createPublicClient, http } from 'viem';
// The offline gate exports the selector logic; the diag reuses it instead of
// keeping a second copy (tsx runs the .mjs; the gate's CLI is behind its
// isMain guard, so importing it has no side effects). Local readAbi stays:
// it resolves the same files with different error semantics.
// @ts-expect-error -- the gate is a plain .mjs module with no .d.ts (repo scripts are untyped by convention, and generating declarations for one consumer was discarded as overkill); the imported shape is structural and behaviorally pinned by check-coordinator-parity.test.mjs
import { selectorsFromAbi } from '../../scripts/check-coordinator-parity.mjs';
import { saigon } from './lib/saigon.js';

const COORDINATOR_ADDRESS: Address = (process.env.VRF_COORDINATOR_ADDRESS ??
  ADDRESSES.saigon.vrf) as Address;
const RPC_URL = process.env.SAIGON_RPC_URL;

const SOURCE_ABI_PATH = resolve(
  import.meta.dirname ?? '.',
  '../artifacts/contracts/VRFCoordinator.sol/VRFCoordinator.json',
);
const DEPLOY_ARTIFACT_PATH = resolve(
  import.meta.dirname ?? '.',
  '../deployments/saigon/VRFCoordinator.json',
);

type SelectorItem = { selector: `0x${string}`; signature: string };

/** Gate `{ selectors, signatures }` (parallel arrays) → per-selector rows. */
function toItems(gate: { selectors: string[]; signatures: string[] }): SelectorItem[] {
  return gate.selectors.map((selector, i) => ({
    selector: selector as `0x${string}`,
    signature: gate.signatures[i],
  }));
}

function readAbi(path: string): AbiItem[] {
  if (!existsSync(path)) {
    throw new Error(
      `${path} is missing — compile first: pnpm --filter @cryptoduels/contracts exec hardhat compile`,
    );
  }
  return (JSON.parse(readFileSync(path, 'utf8')) as { abi: AbiItem[] }).abi;
}

async function main() {
  const sourceItems = toItems(selectorsFromAbi(readAbi(SOURCE_ABI_PATH)));
  const artifactItems = toItems(selectorsFromAbi(readAbi(DEPLOY_ARTIFACT_PATH)));
  const artifactSelectors = new Set(artifactItems.map((x) => x.selector));

  const client = createPublicClient({
    chain: saigon,
    transport: http(RPC_URL ?? saigon.rpcUrls.default.http[0]),
  });

  console.log(`\n=== VRFCoordinator parity: artifact ⇄ live chain (Saigon) ===`);
  console.log(`Coordinator: ${COORDINATOR_ADDRESS}`);

  let code: string | undefined;
  try {
    code = await client.getBytecode({ address: COORDINATOR_ADDRESS });
  } catch (err) {
    throw new Error(
      `No bytecode at ${COORDINATOR_ADDRESS}: ${err instanceof Error ? err.message : err}`,
    );
  }
  if (!code)
    throw new Error(`getBytecode returned undefined for ${COORDINATOR_ADDRESS} — not a contract?`);
  const body = code.slice(2).toLowerCase();

  const bySelector = new Map<string, string>();
  for (const item of [...sourceItems, ...artifactItems])
    bySelector.set(item.selector, item.signature);

  // Union of both faces, so a selector only one side has still gets a row.
  const rows = [
    ...new Set([...sourceItems.map((x) => x.selector), ...artifactItems.map((x) => x.selector)]),
  ].sort();

  const mark = (present: boolean) => (present ? 'yes' : '  -  ');
  // Dynamic width: the longest real signature (fulfillRandomSeed((uint256[2],
  // uint256,address),bytes32) at 57 chars) must never be clipped.
  const sigWidth = Math.max(44, ...rows.map((s) => (bySelector.get(s) ?? s).length));
  let drift = 0;
  console.log(
    `\n  ${'SELECTOR'.padEnd(10)}  ${'SIGNATURE'.padEnd(sigWidth)}  ${'ARTIFACT'.padEnd(8)}  CHAIN`,
  );
  for (const selector of rows) {
    const inArtifact = artifactSelectors.has(selector);
    const inChain = body.includes(selector.slice(2));
    const signature = bySelector.get(selector) ?? selector;
    const line = `  ${selector}  ${signature.padEnd(sigWidth)}  ${mark(inArtifact)}  ${mark(inChain)}`;
    if (inArtifact !== inChain) {
      drift += 1;
      console.log(`${line}  DRIFT`);
    } else {
      console.log(line);
    }
  }

  console.log(
    `\nSource (compiled) has ${sourceItems.length} selectors · artifact ${artifactItems.length} · chain compared over ${rows.length}.`,
  );
  if (drift > 0) {
    console.error(
      `\nDRIFT: ${drift} selector(s) differ between the committed artifact and the live coordinator at ${COORDINATOR_ADDRESS}.\n` +
        'The deployed bytecode does not match the artifact it was supposedly deployed from — treat the\n' +
        'coordinator as unverified. Redeploy per docs/runbooks/vrf-coordinator-deploy.md and refresh the\n' +
        'committed artifact and baseline (scripts/check-coordinator-parity.mjs --update).',
    );
    process.exit(1);
  }
  console.log('\nOK: artifact and live chain agree on every selector.');
}

main().catch((err) => {
  console.error('\nDIAG FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
