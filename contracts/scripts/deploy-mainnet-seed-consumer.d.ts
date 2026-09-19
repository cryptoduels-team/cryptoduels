/**
 * Deploy MinimalVRFConsumer on Ronin MAINNET (chain 2020).
 *
 * One-time ops script: deploys the seed source for the pool-based courier.
 * The consumer emits RandomSeedFulfilled(uint256 seed) events that the
 * courier watches to fill its seed pool.
 *
 * Reuses the encodeDeployData-CON-args pattern from vrf-oracle-probe.ts
 * (lesson: without constructor arg, viaIR abi_decode reverts).
 *
 * Usage:
 *   cd contracts && npx tsx scripts/deploy-mainnet-seed-consumer.ts
 *
 * Requires: DEPLOYER_PRIVATE_KEY + MAINNET_RPC_URL in .env.
 */
import 'dotenv/config';
//# sourceMappingURL=deploy-mainnet-seed-consumer.d.ts.map