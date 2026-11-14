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
import { createVrfOracleService } from '../vrf/oracle-service.js';

/**
 * Whether the worker operates as a VRF oracle keeper.
 *
 * Enabled only when BOTH `VRF_ORACLE_KEY` and `VRF_COORDINATOR_ADDRESS` are set.
 * The coordinator address must be a non-empty, zero-padded hex address.
 */
export function resolveVrfOracleEnabled(oracleKey: string, coordinatorAddress: string): boolean {
  if (!oracleKey || !coordinatorAddress) return false;
  const key = oracleKey.trim();
  const addr = coordinatorAddress.trim();
  if (key === '' || addr === '') return false;
  // Must look like a valid hex address (0x + 40 hex chars).
  if (!/^0x[0-9a-fA-F]{40}$/.test(addr)) return false;
  return true;
}

interface VrfOracleClients {
  publicClient: PublicClient;
  walletClient: WalletClient;
  wsPublicClient: PublicClient | null;
}

/**
 * Start the VRF oracle keeper when configured; `undefined` when not.
 */
export async function startVrfOracleIfConfigured(
  clients: VrfOracleClients,
): Promise<(() => void) | undefined> {
  const oracleKey = process.env.VRF_ORACLE_KEY ?? '';
  const coordinatorAddress = process.env.VRF_COORDINATOR_ADDRESS ?? '';
  if (!resolveVrfOracleEnabled(oracleKey, coordinatorAddress)) {
    // The keeper being off has to be louder than the keeper being on. Silence
    // here is what let a configured-but-unstarted oracle look like a live one:
    // duels were requested, nobody fulfilled, and nothing in the log said why.
    logger.warn('vrf_oracle_disabled', {
      action: 'vrf_oracle_disabled',
      missing: [
        oracleKey.trim() === '' ? 'VRF_ORACLE_KEY' : null,
        coordinatorAddress.trim() === ''
          ? 'VRF_COORDINATOR_ADDRESS'
          : 'VRF_COORDINATOR_ADDRESS (malformed)',
      ].filter((v) => v !== null),
    });
    return undefined;
  }

  // A dedicated WebSocket client is preferred but not required: viem's
  // watchContractEvent polls when the transport is HTTP. Without this fallback
  // the keeper simply never started on a poll-only deployment — silently, which
  // reads like a dead oracle rather than a disabled one.
  const watchClient = clients.wsPublicClient ?? clients.publicClient;

  const oracle = createVrfOracleService({
    publicClient: clients.publicClient,
    walletClient: clients.walletClient,
    wsPublicClient: watchClient,
    coordinatorAddress: coordinatorAddress.trim() as `0x${string}`,
    oracleKey: oracleKey.trim() as `0x${string}`,
  });
  await oracle.start();
  return oracle.stop;
}
