/**
 * Deploy VRFCoordinator on Saigon (ADR-0034).
 *
 * Steps:
 *   1. Deploy VRFCoordinator with initialOwner = deployer.
 *   2. If env vars VRF_ORACLE_PUBKEY_X and VRF_ORACLE_PUBKEY_Y are present,
 *      compute keyHash and emit a structured log with the call parameters.
 *      setOracleKey is called via a follow-up script (deploy/09-deploy-vrf-coordinator.ts
 *      deploys; a separate post-deploy call commits the key).
 *   3. If the key is absent, skip key commitment with a loud warning — the owner
 *      can call setOracleKey later. The deploy itself is NOT a failure.
 *
 * Usage:
 *   cd contracts && npx hardhat deploy --network hardhat --tags VRFCoordinator
 *
 * Structured log (fund-adjacent, per AGENTS.md):
 *   { action, coordinator, keyHash?, txHash?, timestamp }
 */

import { keccak256 } from 'viem';
import { artifacts, deployScript } from '../rocketh/deploy.js';
import { assertDeployableBytecode, assertDeployableEnvironment } from '../rocketh/deploy-guard.js';
import { RONIN_TX_FEES } from '../rocketh/tx-fees.js';

export default deployScript(
  async ({ deploy, namedAccounts, network }) => {
    assertDeployableEnvironment({ network });
    assertDeployableBytecode(artifacts.VRFCoordinator.deployedBytecode, 'VRFCoordinator');

    const { deployer } = namedAccounts;

    // ── Deploy the coordinator ────────────────────────────────────────
    const deployResult = await deploy('VRFCoordinator', {
      account: deployer,
      artifact: artifacts.VRFCoordinator,
      args: [deployer],
      ...RONIN_TX_FEES,
    });

    // biome-ignore lint/suspicious/noConsole: structured deploy output
    console.log(`VRFCoordinator deployed at: ${deployResult.address}`);

    // ── Key commitment (optional but loud) ────────────────────────────
    const pkX = process.env.VRF_ORACLE_PUBKEY_X;
    const pkY = process.env.VRF_ORACLE_PUBKEY_Y;

    if (!pkX || !pkY) {
      // console.warn is allowed by biome config options.allow
      console.warn(
        '\n' +
          '⚠️  [VRF] Oracle key env vars absent (VRF_ORACLE_PUBKEY_X / VRF_ORACLE_PUBKEY_Y).\n' +
          '  setOracleKey must be called later by the owner:\n' +
          `    cast send <coordinator> "setOracleKey(uint256[2])" '[<x>, <y>]' --rpc-url <rpc>\n` +
          '  Generate a keypair first:\n' +
          '    npx tsx scripts/generate-vrf-oracle-key.ts\n' +
          `  { action: "vrf_oracle_key_pending", coordinator: "${deployResult.address}" }\n`,
      );
      // biome-ignore lint/suspicious/noConsole: structured deploy log
      console.log(
        JSON.stringify({ action: 'vrf_oracle_key_pending', coordinator: deployResult.address }),
      );
      return;
    }

    // Validate the pubkey components look like uint256 hex values.
    const re = /^0x[0-9a-fA-F]{1,64}$/;
    if (!re.test(pkX) || !re.test(pkY)) {
      throw new Error(
        `VRF oracle pubkey must be 0x-prefixed hex (≤ 32 bytes): X="${pkX}" Y="${pkY}"`,
      );
    }

    const pkXBigInt = BigInt(pkX);
    const pkYBigInt = BigInt(pkY);

    // Compute keyHash exactly as VRFCoordinator.setOracleKey does (line 62):
    //   keyHash = keccak256(abi.encode(pk))  where pk is uint256[2].
    // abi.encode pads each uint256 to 32 bytes (right-aligned, big-endian).
    const encoded =
      pkXBigInt.toString(16).padStart(64, '0') + pkYBigInt.toString(16).padStart(64, '0');
    const keyHash = keccak256(`0x${encoded}`);

    // Emit structured log with call parameters for the post-deploy step.
    // biome-ignore lint/suspicious/noConsole: structured deploy log
    console.log(
      JSON.stringify({
        action: 'vrf_oracle_key_set',
        coordinator: deployResult.address,
        keyHash,
        // Parameters to call: setOracleKey([pkX, pkY])
        // To execute:
        //   cast send <deployResult.address> "setOracleKey(uint256[2])" '[${pkXBigInt}, ${pkYBigInt}]' --rpc-url <rpc>
        args: [pkXBigInt, pkYBigInt],
        timestamp: Date.now(),
      }),
    );

    // biome-ignore lint/suspicious/noConsole: structured deploy output
    console.log(`setOracleKey parameters ready — call with pk=[${pkXBigInt}, ${pkYBigInt}]`);
  },
  { tags: ['VRFCoordinator'], dependencies: [] },
);
