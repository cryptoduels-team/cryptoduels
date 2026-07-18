/**
 * Saigon player fixture (chain-only) for F2-P0 Saigon variant.
 *
 * Provides the three actors needed by chain-only specs (deposit, withdraw,
 * createDuel via operator) without spinning up a browser context. Each spec
 * that drives only the chain uses this fixture; the UI-flow specs use
 * `saigon-players-ui.ts` which adds `context` + `page` per player.
 *
 * Private keys come from env vars populated by `global-setup.saigon.ts`:
 *   - PRIVATE_KEY_OPERATOR — Vault OPERATOR_ROLE holder (Backend wallet)
 *   - PRIVATE_KEY_PLAYER_A — funded with RON + USDC on Saigon
 *   - PRIVATE_KEY_PLAYER_B — funded with RON + USDC on Saigon
 *
 * @security Private keys are testnet-only. Operator key MUST hold OPERATOR_ROLE
 *   on the deployed Vault — globalSetup pre-flight verifies this and aborts
 *   loud if mismatched.
 */

import { test as base } from '@playwright/test';
import { type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

export type SaigonPlayer = {
  readonly label: 'operator' | 'A' | 'B';
  readonly address: Address;
  readonly privateKey: Hex;
};

type SaigonFixtures = {
  operator: SaigonPlayer;
  playerA: SaigonPlayer;
  playerB: SaigonPlayer;
};

function readPk(envVar: string, label: SaigonPlayer['label']): SaigonPlayer {
  const pk = process.env[envVar];
  if (!pk || !pk.startsWith('0x') || pk.length !== 66) {
    throw new Error(
      `${envVar} missing or malformed. Populate .env.integration.saigon with a 0x-prefixed 32-byte hex private key before running pnpm test:e2e:integration:saigon.`,
    );
  }
  const hexPk = pk as Hex;
  return {
    label,
    address: privateKeyToAccount(hexPk).address,
    privateKey: hexPk,
  };
}

export const saigonTest = base.extend<SaigonFixtures>({
  operator: async ({}, use) => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(readPk('PRIVATE_KEY_OPERATOR', 'operator'));
  },
  playerA: async ({}, use) => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(readPk('PRIVATE_KEY_PLAYER_A', 'A'));
  },
  playerB: async ({}, use) => {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(readPk('PRIVATE_KEY_PLAYER_B', 'B'));
  },
});

export { expect } from '@playwright/test';
