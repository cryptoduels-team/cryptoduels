/**
 * Saigon F2-P0 RED-1 — stack reaches Saigon real.
 *
 * Variant of `01-stack-up.integration.spec.ts` that runs against Saigon testnet
 * (chain ID 202601) instead of hardhat local. Verifies that globalSetup:
 *   1. Wrote `.env.integration.saigon` with Vault + USDC + Resolver addresses
 *      read from `contracts/deployments/saigon/*.json`.
 *   2. The Saigon RPC is reachable and reports chainId 202601.
 *   3. The deployed Vault and the official Saigon USDC have bytecode (i.e. the
 *      addresses in `deployments/saigon/` still point to a deployed contract,
 *      not a stale or wrong address).
 *   4. The frontend boots with `NEXT_PUBLIC_CHAIN_ID=202601` and returns 200.
 *
 * If THIS smoke spec fails, none of the Phase B specs (deposit/duel/withdraw
 * against Saigon) can possibly pass. Keep this spec extremely focused — every
 * assertion here gates the rest of the variant.
 *
 * @scope Phase A — infrastructure scaffolding only. Phase B adds 6 specs that
 *   exercise the full lifecycle with real VRF callbacks and outcome-independent
 *   invariants (see engram `sdd/saigon-f2-p0-variant/proposal`).
 */
import { expect, test } from '@playwright/test';
import { getSaigonAddresses, saigonPublicClient } from './fixtures/chain-helpers.saigon';
const SAIGON_CHAIN_ID = 202601;
test.describe('F2-P0 Saigon RED-1 · stack reaches Saigon real', () => {
    test('Saigon RPC responds with chainId 202601', async () => {
        const chainId = await saigonPublicClient.getChainId();
        expect(chainId).toBe(SAIGON_CHAIN_ID);
    });
    test('addresses are loaded from .env.integration.saigon', () => {
        const addresses = getSaigonAddresses();
        expect(addresses.vault).toMatch(/^0x[a-fA-F0-9]{40}$/);
        expect(addresses.usdc).toMatch(/^0x[a-fA-F0-9]{40}$/);
        expect(addresses.resolver).toMatch(/^0x[a-fA-F0-9]{40}$/);
    });
    test('vault contract is deployed on Saigon (has bytecode)', async () => {
        const { vault } = getSaigonAddresses();
        const bytecode = await saigonPublicClient.getCode({ address: vault });
        expect(bytecode).toBeDefined();
        expect(bytecode).not.toBe('0x');
    });
    test('official Saigon USDC has bytecode', async () => {
        const { usdc } = getSaigonAddresses();
        const bytecode = await saigonPublicClient.getCode({ address: usdc });
        expect(bytecode).toBeDefined();
        expect(bytecode).not.toBe('0x');
    });
    test('GameResolver has bytecode on Saigon', async () => {
        const { resolver } = getSaigonAddresses();
        const bytecode = await saigonPublicClient.getCode({ address: resolver });
        expect(bytecode).toBeDefined();
        expect(bytecode).not.toBe('0x');
    });
    test('frontend health: GET / returns 200', async ({ page }) => {
        const response = await page.goto('/');
        expect(response?.status()).toBe(200);
    });
});
//# sourceMappingURL=01-stack-up.saigon.integration.spec.js.map