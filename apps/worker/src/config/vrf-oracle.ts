/**
 * VRF oracle service config — whether the keeper is enabled, and its boot path.
 *
 * Lives apart from `env-validator.ts` on purpose: that module builds the frozen
 * config singleton at import time, which exits the process when required variables
 * are missing. A policy this small must be testable without standing up a whole
 * environment, and an unconfigured keeper must never block the worker.
 *
 * @module config/vrf-oracle
 */

import type { PublicClient, WalletClient } from 'viem';
import { logger } from '../logger.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { createVrfOracleService } from '../vrf/oracle-service.js';

/**
 * Whether the worker operates as a VRF oracle keeper.
 *
 * Enabled only when BOTH `VRF_ORACLE_KEY` and `VRF_COORDINATOR_ADDRESS` are set.
 * The oracle key must be a secp256k1 private key (0x + 64 hex chars) and the
 * coordinator address a non-empty, zero-padded hex address.
 */
export function resolveVrfOracleEnabled(oracleKey: string, coordinatorAddress: string): boolean {
  if (!oracleKey || !coordinatorAddress) return false;
  const key = oracleKey.trim();
  const addr = coordinatorAddress.trim();
  if (key === '' || addr === '') return false;
  // Must look like a valid hex address (0x + 40 hex chars).
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return false;
  // A secp256k1 private key is 0x + 64 hex chars (32 bytes). Rejecting a
  // malformed key here keeps it out of the crypto layer, where it would fail
  // obscurely inside prove().
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) return false;
  return true;
}

interface VrfOracleClients {
  publicClient: PublicClient;
  walletClient: WalletClient;
  wsPublicClient: PublicClient | null;
}

/**
 * Factory type for the VRF oracle service — enables test injection without
 * mocking our own source.
 */
export type VrfOracleFactory = (config: Parameters<typeof createVrfOracleService>[0]) => {
  start: () => Promise<void>;
  stop: () => void;
};

/**
 * Start the VRF oracle keeper when configured; `undefined` when not.
 * @param createOracleOverride — optional factory replacement (for tests).
 */
export async function startVrfOracleIfConfigured(
  clients: VrfOracleClients,
  nonceQueue: NonceQueue,
  createOracleOverride?: VrfOracleFactory,
): Promise<(() => void) | undefined> {
  const makeOracle = createOracleOverride ?? createVrfOracleService;
  const oracleKey = process.env.VRF_ORACLE_KEY ?? '';
  const coordinatorAddress = process.env.VRF_COORDINATOR_ADDRESS ?? '';
  if (!resolveVrfOracleEnabled(oracleKey, coordinatorAddress)) {
    const key = oracleKey.trim();
    const addr = coordinatorAddress.trim();
    // Silence here is what let a configured-but-unstarted oracle look live: duels
    // were requested, nobody fulfilled, and nothing in the log said why.
    //
    // The level separates a deliberate deployment (nothing set) from a broken one
    // (something set, something missing or malformed). Warning on both would put
    // the real misconfiguration in the same bucket as every dev boot, and an
    // alert nobody reads is the same as no alert.
    if (key === '' && addr === '') {
      logger.debug('vrf_oracle_not_configured', {
        action: 'vrf_oracle_not_configured',
        hint: 'Set VRF_ORACLE_KEY and VRF_COORDINATOR_ADDRESS to run the keeper.',
      });
    } else {
      const missing: string[] = [];
      if (key === '') missing.push('VRF_ORACLE_KEY (missing)');
      else if (!/^0x[0-9a-fA-F]{64}$/.test(key))
        missing.push('VRF_ORACLE_KEY (malformed: expected 0x + 64 hex chars)');
      if (addr === '') missing.push('VRF_COORDINATOR_ADDRESS (missing)');
      else if (!/^0x[0-9a-fA-F]{40}$/.test(addr))
        missing.push('VRF_COORDINATOR_ADDRESS (malformed)');
      logger.warn('vrf_oracle_disabled', { action: 'vrf_oracle_disabled', missing });
    }
    return undefined;
  }

  // A dedicated WebSocket client is preferred but not required: viem's
  // watchContractEvent polls when the transport is HTTP. Without this fallback
  // the keeper simply never started on a poll-only deployment — silently, which
  // reads like a dead oracle rather than a disabled one.
  const watchClient = clients.wsPublicClient ?? clients.publicClient;

  const oracle = makeOracle({
    publicClient: clients.publicClient,
    walletClient: clients.walletClient,
    wsPublicClient: watchClient,
    coordinatorAddress: coordinatorAddress.trim() as `0x${string}`,
    oracleKey: oracleKey.trim() as `0x${string}`,
    nonceQueue,
  });
  await oracle.start();
  return oracle.stop;
}
