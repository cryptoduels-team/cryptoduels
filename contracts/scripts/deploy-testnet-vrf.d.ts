/**
 * Deploy TestnetVRFCoordinator + upgrade CryptoDuelsVault proxy to use it.
 *
 * Steps:
 *   1. Deploy TestnetVRFCoordinator (no constructor args)
 *   2. Deploy new CryptoDuelsVault implementation with TestnetVRF as constructor arg
 *   3. Call upgradeToAndCall on the proxy
 *   4. Verify vrfCoordinator() returns the new address
 *
 * Usage:
 *   cd contracts && npx tsx scripts/deploy-testnet-vrf.ts
 */
import 'dotenv/config';
//# sourceMappingURL=deploy-testnet-vrf.d.ts.map