/**
 * VRF Oracle Health Probe — standalone script for Saigon testnet.
 *
 * Deploys MinimalVRFConsumer, requests randomness with compliant gasPrice
 * (basefee + 30 gwei offset, minimum 21 gwei), waits up to 30 min for callback.
 *
 * Exit 0 = oracle healthy → proceed with upgrade.
 * Exit 1 = oracle dead → STOP, report to Ronin team.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/vrf-oracle-probe.ts
 *
 * Requires OPERATOR_PRIVATE_KEY in .env.
 */
import 'dotenv/config';
//# sourceMappingURL=vrf-oracle-probe.d.ts.map