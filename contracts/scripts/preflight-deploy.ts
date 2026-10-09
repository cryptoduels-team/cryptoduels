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
  verifyRpcChainId,
} from './deploy-preflight.lib.js';

const RPC_ENV: Record<string, string> = { saigon: 'SAIGON_RPC_URL', mainnet: 'MAINNET_RPC_URL' };
const DEFAULT_RPC: Record<string, string> = {
  saigon: 'https://saigon-testnet.roninchain.com/rpc',
  mainnet: 'https://api.roninchain.com/rpc',
};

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
  const rpcCheck = await verifyRpcChainId(rpcUrl, decision.chainId);
  if (!rpcCheck.ok) {
    // Fail closed: deploying with an unverified RPC is exactly the mistake this gate exists for.
    console.error(`Refusing to deploy: ${decision.target} RPC check failed — ${rpcCheck.reason}.`);
    process.exit(1);
  }

  console.log(`Deploy preflight OK — target ${decision.target} (chainId ${decision.chainId}).`);
}

void main();
