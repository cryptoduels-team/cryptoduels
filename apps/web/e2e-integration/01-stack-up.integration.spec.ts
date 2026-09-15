/**
 * RED-1 — Stack orchestration test.
 *
 * Verifies that globalSetup successfully:
 *   1. Started a hardhat node on 127.0.0.1:8545
 *   2. Deployed CryptoDuelsVault, GameResolver, MockUSDC, MockVRFCoordinator
 *   3. Wrote the addresses into `.env.integration`
 *   4. Spawned the VRF bot
 *
 * If THIS test fails, none of RED-2/3/4 can possibly pass — the rest cascades
 * from the stack being up. Keep this spec extremely focused.
 *
 * @red Expected to FAIL until globalSetup is implemented (GREEN phase).
 */

import { expect, test } from '@playwright/test';
import { getAddresses, publicClient } from './fixtures/chain-helpers';

test.describe('F2-P0 RED-1 · stack orchestration', () => {
  test('hardhat node responds on 127.0.0.1:8545', async () => {
    const blockNumber = await publicClient.getBlockNumber();
    expect(blockNumber).toBeGreaterThanOrEqual(0n);
  });

  test('addresses are written to .env.integration', () => {
    const addresses = getAddresses();
    expect(addresses.vault).toMatch(/^0x[a-fA-F0-9]{40}$/);
    expect(addresses.usdc).toMatch(/^0x[a-fA-F0-9]{40}$/);
    expect(addresses.vrf).toMatch(/^0x[a-fA-F0-9]{40}$/);
    expect(addresses.resolver).toMatch(/^0x[a-fA-F0-9]{40}$/);
  });

  test('vault contract is deployed (has bytecode)', async () => {
    const { vault } = getAddresses();
    const bytecode = await publicClient.getBytecode({ address: vault });
    expect(bytecode).toBeDefined();
    expect(bytecode).not.toBe('0x');
  });

  test('frontend health: GET / returns 200', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
  });

  test('worker health: GET /healthz returns 200', async ({ request }) => {
    const response = await request.get('http://127.0.0.1:8080/healthz');
    expect(response.status()).toBe(200);
  });
});
