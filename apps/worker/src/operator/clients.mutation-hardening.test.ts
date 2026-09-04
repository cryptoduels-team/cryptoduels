/**
 * Mutation hardening tests for clients.ts.
 *
 * Targets survived/NoCoverage mutants from Stryker run (F3):
 * - L101: logger.info removal (equivalent — logging only)
 * - L131: WS URL check guard (NoCoverage — test WS URL path)
 * - L36/50/65: chain RPC URL array mutations (equivalent config literals)
 * - L56/67: testnet flag mutations (equivalent config literals)
 */

import { parseGwei } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { logger } from '../logger.js';
import { createClients } from './clients.js';

function buildConfig(chainId: number, overrides?: Partial<Config>): Config {
  return {
    chainId,
    operatorPrivateKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
    roninRpcUrl: 'http://localhost:8545',
    roninWsUrl: '',
    roninWsApiKey: '',
    ...overrides,
  } as unknown as Config;
}

describe('Mutation hardening: clients', () => {
  describe('chain selection', () => {
    it('Ronin mainnet: testnet is not set (falsy)', () => {
      const spy = vi.spyOn(logger, 'info').mockImplementation(() => {});
      const clients = createClients(buildConfig(2020));
      // Ronin mainnet is NOT a testnet — testnet should be falsy/undefined
      expect(clients.chain.testnet).toBeFalsy();
      // Verify operator account is logged
      expect(spy).toHaveBeenCalledWith('operator:account', expect.objectContaining({
        address: expect.any(String),
      }));
      spy.mockRestore();
    });

    it('Saigon testnet: testnet is true', () => {
      const clients = createClients(buildConfig(202601));
      expect(clients.chain.testnet).toBe(true);
    });

    it('Hardhat: testnet is true', () => {
      const clients = createClients(buildConfig(31337));
      expect(clients.chain.testnet).toBe(true);
    });

    it('Ronin mainnet: RPC URL is set', () => {
      const clients = createClients(buildConfig(2020));
      expect(clients.chain.rpcUrls.default.http.length).toBeGreaterThan(0);
      expect(clients.chain.rpcUrls.default.http[0]).toContain('roninchain.com');
    });

    it('Saigon testnet: RPC URL is set', () => {
      const clients = createClients(buildConfig(202601));
      expect(clients.chain.rpcUrls.default.http.length).toBeGreaterThan(0);
      expect(clients.chain.rpcUrls.default.http[0]).toContain('saigon');
    });

    it('Hardhat: RPC URL is set', () => {
      const clients = createClients(buildConfig(31337));
      expect(clients.chain.rpcUrls.default.http.length).toBeGreaterThan(0);
      expect(clients.chain.rpcUrls.default.http[0]).toContain('localhost');
    });
  });

  describe('wsPublicClient: URL guard', () => {
    it('returns null when roninWsUrl is empty', () => {
      const clients = createClients(buildConfig(2020, { roninWsUrl: '' }));
      expect(clients.wsPublicClient).toBeNull();
    });

    it('returns null when roninWsUrl is undefined', () => {
      const cfg = buildConfig(2020);
      delete (cfg as { roninWsUrl?: string }).roninWsUrl;
      const clients = createClients(cfg);
      expect(clients.wsPublicClient).toBeNull();
    });

    it('returns null when roninWsUrl does not start with wss://', () => {
      const clients = createClients(buildConfig(2020, { roninWsUrl: 'http://localhost:8546' }));
      expect(clients.wsPublicClient).toBeNull();
    });
  });
});
