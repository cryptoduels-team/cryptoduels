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

    // Ownable fixes the owner in the constructor, so "deploy then transfer" (the
    // repo's usual flow for the vault) would leave a window where the deployer
    // EOA owns a contract that can rotate the oracle key. Passing the Safe here
    // closes that window: there is never a moment the EOA holds the power.
    const configuredOwner = process.env.VRF_COORDINATOR_OWNER?.trim();
    if (configuredOwner && !/^0x[0-9a-fA-F]{40}$/.test(configuredOwner)) {
      throw new Error(`VRF_COORDINATOR_OWNER must be a 0x-prefixed address: "${configuredOwner}"`);
    }
    const initialOwner = (configuredOwner || deployer) as `0x${string}`;

    // ── Deploy the coordinator ────────────────────────────────────────
    const deployResult = await deploy('VRFCoordinator', {
      account: deployer,
      artifact: artifacts.VRFCoordinator,
      args: [initialOwner],
      ...RONIN_TX_FEES,
    });

    // biome-ignore lint/suspicious/noConsole: structured deploy output
    console.log(`VRFCoordinator deployed at: ${deployResult.address}`);
    // biome-ignore lint/suspicious/noConsole: structured deploy log
    console.log(
      JSON.stringify({
        action: 'vrf_coordinator_deployed',
        coordinator: deployResult.address,
        owner: initialOwner,
        ownerIsDeployer: initialOwner.toLowerCase() === deployer.toLowerCase(),
        timestamp: Date.now(),
      }),
    );
    if (initialOwner.toLowerCase() === deployer.toLowerCase()) {
      console.warn(
        '[VRF] Coordinator owned by the deployer EOA. Acceptable on testnet only; ' +
          'on mainnet pass VRF_COORDINATOR_OWNER so the Safe owns the oracle key.',
      );
    }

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
        // Serialized as strings: JSON.stringify throws on BigInt.
        args: [pkXBigInt.toString(), pkYBigInt.toString()],
        timestamp: Date.now(),
      }),
    );

    // biome-ignore lint/suspicious/noConsole: structured deploy output
    console.log(`setOracleKey parameters ready — call with pk=[${pkXBigInt}, ${pkYBigInt}]`);
  },
  { tags: ['VRFCoordinator'], dependencies: [] },
);
