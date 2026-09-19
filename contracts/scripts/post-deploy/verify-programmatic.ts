/**
 * Programmatic Sourcify v2 verification for deployed contracts.
 *
 * Uses the Sourcify v2 REST API directly (no extra dependencies) to verify
 * deployed contracts. Integrates into post-deploy scripts, CI, etc.
 *
 * Usage as a library:
 *   import { verifyDeployment } from './scripts/post-deploy/verify-programmatic.js';
 *   const ok = await verifyDeployment({ address, chainId, artifact });
 *
 * Usage standalone:
 *   cd contracts && npx hardhat run scripts/post-deploy/verify-programmatic.ts \
 *     --network ronin
 *
 * Requires .env:
 *   VERIFY_ADDRESS        — deployed contract address
 *   CHAIN_ID              — Ronin chain ID (2020 mainnet, 202601 Saigon)
 *   SOURCIFY_SERVER_URL   — Sourcify server URL (default: https://sourcify.roninchain.com/server)
 *   ARTIFACT_PATH         — path to the deployment JSON artifact
 */

import 'dotenv/config';
import { type Address, getAddress } from 'viem';
import { ronin } from '../lib/ronin.js';
import { saigon } from '../lib/saigon.js';

export interface VerifyOptions {
  /** Deployed contract address */
  address: Address;
  /** Chain ID: 2020 (Ronin mainnet) or 202601 (Saigon testnet) */
  chainId: number;
  /** Deployment artifact (from deployments/<network>/). Must have `address`, `metadata`, `bytecode`. */
  artifact: Record<string, unknown>;
  /** Sourcify server URL — Ronin uses https://sourcify.roninchain.com/server */
  sourcifyServerUrl?: string;
  /** Number of retries on failure (default: 3) */
  retries?: number;
}

// Sourcify v2 server URL for Ronin — no trailing slash (v1 API with trailing
// slash was eliminated in Sourcify 4.0.0; v2 uses /v2/verify/metadata).
const DEFAULT_SOURCIFY_SERVER_URL = 'https://sourcify.roninchain.com/server';

const CHAIN_ID_MAP: Record<string, number> = {
  ronin: 2020,
  saigon: 202601,
};

/**
 * Verify a deployed contract via Sourcify v2 API.
 *
 * The v2 API accepts a POST to /v2/verify/metadata with a multipart form
 * containing the metadata JSON and source files (if needed). Sourcify
 * automatically handles matched vs partial verification.
 *
 * @returns true if verification succeeded, false on failure.
 */
export async function verifyDeployment(options: VerifyOptions): Promise<boolean> {
  const {
    address,
    chainId,
    artifact,
    sourcifyServerUrl = DEFAULT_SOURCIFY_SERVER_URL,
    retries = 3,
  } = options;

  const normalizedAddress = getAddress(address);
  console.log(`Verifying ${normalizedAddress} on chain ${chainId}...`);

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await submitToSourcify({
        address: normalizedAddress,
        chainId,
        artifact,
        sourcifyServerUrl,
      });

      if (result) {
        console.log(`✓ Verification succeeded (attempt ${attempt}/${retries})`);
        return true;
      }
    } catch (error) {
      console.warn(`Attempt ${attempt}/${retries} failed:`, (error as Error).message);

      if (attempt >= retries) {
        console.error('All retry attempts exhausted. Verification failed.');
        return false;
      }

      // Exponential backoff: 2s, 4s, 8s...
      const delay = 2000 * 2 ** (attempt - 1);
      console.log(`Retrying in ${delay / 1000}s...`);
      await sleep(delay);
    }
  }

  return false;
}

/**
 * Submit a contract to Sourcify v2 API.
 *
 * Sourcify v2 accepts:
 *   POST /v2/verify/metadata
 *   Content-Type: multipart/form-data
 *   Fields:
 *     - address: contract address
 *     - chain: chain ID
 *     - metadata: contract metadata JSON (from hardhat-deploy artifacts)
 *
 * The API returns a JSON body with verification status.
 */
async function submitToSourcify(options: {
  address: Address;
  chainId: number;
  artifact: Record<string, unknown>;
  sourcifyServerUrl: string;
}): Promise<boolean> {
  const { address, chainId, artifact: artifactData, sourcifyServerUrl } = options;

  // Sourcify v2 metadata endpoint
  const metadata = artifactData.metadata as Record<string, unknown> | undefined;
  const output = artifactData.output as Record<string, unknown> | undefined;

  // Build metadata JSON — Sourcify v2 needs the full compiler metadata
  // or at minimum the creation code/runtime bytecode + ABI.
  const sourcifyMetadata = {
    version: (metadata?.version as string) ?? '0.8.28',
    settings: (metadata?.settings as Record<string, unknown>) ?? {
      optimizer: { enabled: false },
      outputSelection: { '*': ['*'] },
    },
    sources: (metadata?.sources as Record<string, unknown>) ?? {},
    contracts: (output?.contracts as Record<string, unknown[]>) ?? [],
    // Include the deployedBytecode and creationBytecode for matched verification
    deployedBytecode: (artifactData.deployedBytecode as string) ?? '',
    creationBytecode: (artifactData.bytecode as string) ?? '',
  };

  const formData = new FormData();
  formData.append('address', address);
  formData.append('chain', String(chainId));
  formData.append('metadata', JSON.stringify(sourcifyMetadata));

  const response = await fetch(`${sourcifyServerUrl}/v2/verify/metadata`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Sourcify API error ${response.status}: ${text}`);
  }

  const body = (await response.json()) as Record<string, unknown>;
  const isVerified = (body.isVerified as boolean) || (body.status === 'ok');

  console.log(
    `Sourcify response: isVerified=${isVerified}${body.message ? ` — ${body.message}` : ''}`,
  );

  return isVerified;
}

/** Sleep utility for retry backoff */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --- Standalone entry point ---
async function main(): Promise<void> {
  const address = process.env.VERIFY_ADDRESS as Address | undefined;
  const network = process.env.NETWORK ?? 'ronin';
  const artifactPath = process.env.ARTIFACT_PATH;

  // Resolve chain ID
  const chainId = process.env.CHAIN_ID
    ? parseInt(process.env.CHAIN_ID, 10)
    : CHAIN_ID_MAP[network] ?? 2020;

  if (!address) {
    console.error('ERROR: VERIFY_ADDRESS not set in .env');
    console.error('  Example: VERIFY_ADDRESS=0x1234... npx hardhat run scripts/post-deploy/verify-programmatic.ts');
    process.exit(1);
  }

  // Load artifact
  let artifact: Record<string, unknown>;
  if (artifactPath) {
    const { readFileSync } = await import('node:fs');
    artifact = JSON.parse(readFileSync(artifactPath, 'utf-8')) as Record<string, unknown>;
    console.log(`Loading artifact from: ${artifactPath}`);
  } else {
    // Try to load from deployments/<network>/
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    const deploymentsDir = resolve('./deployments', network);

    try {
      const files = await import('node:fs').then((m) => m.readdirSync(deploymentsDir));
      if (files.length === 0) {
        throw new Error(`No artifacts in ${deploymentsDir}`);
      }
      // Use the first JSON file as a fallback artifact
      artifact = JSON.parse(
        readFileSync(resolve(deploymentsDir, files[0]), 'utf-8'),
      ) as Record<string, unknown>;
      console.log(`Loading artifact from: ${deploymentsDir}/${files[0]}`);
    } catch {
      console.error(`No deployment artifacts found in ${deploymentsDir}/`);
      console.error('  Set ARTIFACT_PATH=<path-to-deployment-json> in .env');
      process.exit(1);
    }
  }

  const success = await verifyDeployment({
    address,
    chainId,
    artifact,
    sourcifyServerUrl: process.env.SOURCIFY_SERVER_URL,
  });

  if (!success) {
    console.log('\nVerification failed. Manual options:');
    const server = process.env.SOURCIFY_SERVER_URL ?? DEFAULT_SOURCIFY_SERVER_URL;
    console.log(`  pnpm rocketh-verify -e ${network} sourcify --endpoint ${server}`);
    console.log(`  Visit: ${server}/#/verify/${chainId}/${address}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});