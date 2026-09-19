/**
 * Health check for deployed CryptoDuels contracts on Saigon testnet.
 *
 * Verifies:
 *   1. Proxy responds (owner, operator role)
 *   2. USDC address matches expected
 *   3. VRF coordinator matches expected (via VRFConsumer base)
 *   4. GameResolver set correctly
 *   5. Tiers configured (1, 2, 3)
 *   6. Fee receivers set
 *   7. Accounting invariant (partial): totalEscrow + sum(fees) <= USDC.balanceOf(vault)
 *   8. Contract not paused
 *
 * Usage:
 *   cd contracts && npx hardhat run scripts/health-check.ts --network saigon
 */
import 'dotenv/config';
//# sourceMappingURL=health-check.d.ts.map