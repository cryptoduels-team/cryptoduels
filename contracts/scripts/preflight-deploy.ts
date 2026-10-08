#!/usr/bin/env -S node --import tsx
/**
 * Deploy preflight CLI — I/O only around `deploy-preflight.lib.ts`.
 *
 * Usage (wired into `deploy:saigon` / `deploy:mainnet` in package.json):
 *   node --import tsx scripts/preflight-deploy.ts saigon
 *
 * It refuses before any transaction is signed when:
 *   - the target is not one of the allowed networks,
 *   - `DEPLOYER_PRIVATE_KEY` is missing,
 *   - mainnet is requested without `CONFIRM_MAINNET_DEPLOY=true`,
 *   - the configured RPC does not report the chain id the target expects
 *     (catches a wrong or stale RPC URL, which would otherwise deploy to the
 *     wrong chain or fail halfway through a run).
 *
 * @module scripts/preflight-deploy
 */

import {
  DEPLOY_TARGETS,
  evaluateDeployPreflight,
  TARGET_CHAIN_ID,
} from './deploy-preflight.lib.js';

const RPC_ENV: Record<string, string> = { saigon: 'SAIGON_RPC_URL', mainnet: 'MAINNET_RPC_URL' };
const DEFAULT_RPC: Record<string, string> = {
  saigon: 'https://saigon-testnet.roninchain.com/rpc',
  mainnet: 'https://api.roninchain.com/rpc',
};

async function fetchChainId(rpcUrl: string): Promise<number> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
  });
  if (!res.ok) throw new Error(`RPC responded HTTP ${res.status}`);
  const json = (await res.json()) as { result?: string; error?: { message?: string } };
  if (!json.result) throw new Error(json.error?.message ?? 'no result field');
  const chainId = Number.parseInt(json.result, 16);
  if (!Number.isFinite(chainId)) throw new Error(`unparseable chain id "${json.result}"`);
  return chainId;
}

async function main(): Promise<void> {
  const network = process.argv[2] ?? '';
  const decision = evaluateDeployPreflight({ network, env: process.env });
  if (!decision.ok) {
    console.error(decision.reason);
    console.error(`Allowed targets: ${DEPLOY_TARGETS.join(', ')}`);
    process.exit(1);
  }

  const envVar = RPC_ENV[decision.target];
  const rpcUrl = process.env[envVar] || DEFAULT_RPC[decision.target];
  try {
    const reported = await fetchChainId(rpcUrl);
    if (reported !== decision.chainId) {
      console.error(
        `Refusing to deploy: ${decision.target} expects chainId ${TARGET_CHAIN_ID[decision.target]} but ${envVar} reports ${reported}.`,
      );
      process.exit(1);
    }
  } catch (err) {
    // Fail closed: deploying with an unverified RPC is exactly the mistake this gate exists for.
    console.error(
      `Refusing to deploy: could not verify the RPC chain id for ${decision.target}: ${(err as Error).message}`,
    );
    process.exit(1);
  }

  console.log(`Deploy preflight OK — target ${decision.target} (chainId ${decision.chainId}).`);
}

void main();
