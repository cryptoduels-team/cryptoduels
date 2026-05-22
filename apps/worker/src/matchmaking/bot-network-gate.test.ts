/**
 * Pure function tests for resolveBotEnabled (bot-network-gate.ts).
 *
 * No env manipulation, no module resets — resolveBotEnabled is a pure function
 * that takes (envBotEnabled, chainId) and returns a boolean.
 *
 * Policy: allowlist semantics — bot is enabled ONLY on Saigon testnet (202601).
 * Mainnet (2020) is always blocked. Any other unknown chainId is also blocked.
 */

import { describe, expect, it } from 'vitest';
import { MAINNET_CHAIN_ID, SAIGON_CHAIN_ID, resolveBotEnabled } from './bot-network-gate.js';

describe('resolveBotEnabled — pure function', () => {
  describe('testnet (Saigon 202601)', () => {
    it('GATE-01 env=true + saigon → enabled', () => {
      expect(resolveBotEnabled(true, SAIGON_CHAIN_ID)).toBe(true);
    });

    it('GATE-02 env=false + saigon → disabled', () => {
      expect(resolveBotEnabled(false, SAIGON_CHAIN_ID)).toBe(false);
    });
  });

  describe('mainnet (Ronin 2020) — always blocked', () => {
    it('GATE-03 env=true + mainnet → blocked (returns false)', () => {
      expect(resolveBotEnabled(true, MAINNET_CHAIN_ID)).toBe(false);
    });

    it('GATE-04 env=false + mainnet → false', () => {
      expect(resolveBotEnabled(false, MAINNET_CHAIN_ID)).toBe(false);
    });
  });

  describe('unknown chainId — allowlist semantics block unknown chains', () => {
    it('GATE-05 env=true + anvil (31337) → false (not in allowlist)', () => {
      expect(resolveBotEnabled(true, 31337)).toBe(false);
    });

    it('GATE-06 env=true + arbitrary chainId → false', () => {
      expect(resolveBotEnabled(true, 1)).toBe(false); // Ethereum mainnet
    });
  });
});
