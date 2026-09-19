/**
 * UUPS proxy upgrade script for CryptoDuelsVault — proposes the upgrade tx
 * to be executed through a Gnosis Safe multisig.
 *
 * This script does NOT sign or send the upgrade directly. It builds and
 * verifies the Safe multisig transaction (calldata, target, value) so the
 * operator can propose it via the Safe UI or API-kit SDK.
 *
 * Usage:
 *   cd contracts
 *   npx hardhat run scripts/safe/upgrade-vault-via-safe.ts --network ronin
 *
 * Required .env:
 *   RPC_URL           — Ronin/Saigon RPC endpoint
 *   SAFE_ADDRESS      — Gnosis Safe proxy address (the multisig)
 *   VAULT_PROXY       — CryptoDuelsVault proxy address
 *   NEW_IMPL          — New implementation contract address
 *   EXPECTED_IMPL     — Expected implementation (optional, for dry-run only)
 *   DRY_RUN           — "true" to read-only verify without proposing tx details
 *
 * Flow:
 *   1. Read current implementation from ERC-1967 slot
 *   2. Verify activeDuelCount == 0
 *   3. Encode upgradeToAndCall calldata
 *   4. Verify new impl matches EXPECTED_IMPL (dry-run) or just checks != current (live)
 *   5. Print Safe tx proposal data (toSign hash, Safe UI link)
 *
 * No external Safe SDK dependency — calldata is encoded manually with viem.
 * Execution happens via Safe UI (ronin.safe.onchainden.com) or api-kit.
 */
import 'dotenv/config';
//# sourceMappingURL=upgrade-vault-via-safe.d.ts.map