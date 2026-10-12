/**
 * Verify the deployed vault implementation on Sourcify.
 *
 * Why the GLOBAL instance: the Ronin-hosted Sourcify (sourcify.roninchain.com)
 * answers API clients with a Cloudflare challenge (HTTP 403 + JS challenge), so
 * a machine cannot submit there. The global instance (sourcify.dev/server)
 * lists Ronin Saigon as supported (`supported: true`, chainId 202601) and serves
 * the same API without a challenge.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/verify-sourcify.ts
 *   cd contracts && npx tsx scripts/verify-sourcify.ts --address 0x...
 *   cd contracts && npx tsx scripts/verify-sourcify.ts --dry-run
 *
 * Exit codes: 0 = verified (match), 1 = no match or a server-side failure,
 *             2 = bad usage / missing build artifacts.
 *
 * The contract identifier pins WHICH contract of the standard-json input is
 * being verified; the input carries every source of the compilation, which is
 * what Sourcify needs to rebuild it.
 */

import 'dotenv/config';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildVerifyPayload,
  type SourcifyBuildInfo,
  type SourcifyVerifyPayload,
} from './lib/sourcify-payload.js';

const SOURCIFY_API = 'https://sourcify.dev/server/v2';
const CHAIN_ID = '202601';
const BUILD_INFO_DIR = 'artifacts/build-info';

/** Implementation deployed on Saigon (contracts/deployments/saigon/implementation-ledger.json). */
const DEFAULT_ADDRESS = '0xa248ad65285782364fed0687c388c085db234dcb';

const POLL_ATTEMPTS = 10;
const POLL_INTERVAL_MS = 8_000;

interface BuildInfo extends SourcifyBuildInfo {}

/** Newest build-info file, or null when nothing has been compiled yet. */
function readLatestBuildInfo(): BuildInfo | null {
  let files: string[];
  try {
    files = readdirSync(BUILD_INFO_DIR).filter(
      (f) => f.endsWith('.json') && !f.endsWith('.output.json'),
    );
  } catch {
    return null;
  }
  if (files.length === 0) return null;
  const newest = files.sort().at(-1);
  if (newest === undefined) return null;
  return JSON.parse(readFileSync(path.join(BUILD_INFO_DIR, newest), 'utf8')) as BuildInfo;
}

interface JobResponse {
  readonly isJobCompleted?: boolean;
  readonly verificationId?: string;
  readonly contract?: { readonly match?: string | null; readonly runtimeMatch?: string | null };
  readonly error?: { readonly message?: string; readonly customCode?: string };
}

async function submit(address: string, payload: SourcifyVerifyPayload): Promise<number> {
  const res = await fetch(`${SOURCIFY_API}/verify/${CHAIN_ID}/${address}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json()) as { verificationId?: string; message?: string };
  if (res.status !== 202 || !body.verificationId) {
    console.error(
      `Submission rejected (HTTP ${res.status}): ${body.message ?? JSON.stringify(body)}`,
    );
    return 1;
  }
  console.log(`Accepted — verificationId ${body.verificationId}`);

  for (let attempt = 1; attempt <= POLL_ATTEMPTS; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    const job = (await (
      await fetch(`${SOURCIFY_API}/verify/${body.verificationId}`)
    ).json()) as JobResponse;

    if (job.error) {
      // A server-side failure (e.g. "Failed fetching solc v0.8.28") is not a
      // verdict about the contract: say so instead of reporting "no match".
      console.error(
        `Sourcify error (${job.error.customCode ?? 'unknown'}): ${job.error.message ?? ''}`,
      );
      return 1;
    }
    if (job.isJobCompleted) {
      const match = job.contract?.match ?? null;
      console.log(`Result: match=${match} runtime=${job.contract?.runtimeMatch ?? null}`);
      console.log(
        match
          ? `VERIFIED — https://sourcify.dev/#/lookup/${address}`
          : 'NOT VERIFIED — the compiled bytecode does not match the deployed one.',
      );
      return match ? 0 : 1;
    }
    console.log(`  … pending (attempt ${attempt}/${POLL_ATTEMPTS})`);
  }

  console.error('Timed out waiting for the verification job.');
  return 1;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const addressIdx = args.indexOf('--address');
  const address = addressIdx === -1 ? DEFAULT_ADDRESS : (args[addressIdx + 1] ?? '');

  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    console.error(`Invalid address: ${address}`);
    process.exit(2);
  }

  const buildInfo = readLatestBuildInfo();
  if (!buildInfo) {
    console.error(`No build info under ${BUILD_INFO_DIR} — run "pnpm compile" first.`);
    process.exit(2);
  }

  const payload = buildVerifyPayload(buildInfo);
  console.log(
    `Payload: solc ${payload.compilerVersion}, ${Object.keys(payload.stdJsonInput.sources).length} sources, ` +
      `contract ${payload.contractIdentifier}, chain ${CHAIN_ID}, address ${address}`,
  );

  if (dryRun) {
    console.log('Dry run — payload built, nothing submitted.');
    process.exit(0);
  }

  process.exit(await submit(address, payload));
}

await main();
