/**
 * WebSocket subscription management for the event listener.
 *
 * Extracted from EventListener to keep the class under 400 lines.
 * Pure function — no class state dependencies.
 */

import type { Log, PublicClient } from 'viem';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';

/**
 * Subscribe to contract events via WebSocket.
 *
 * Returns an unwatch handle or null if subscription fails.
 */
export function startWsSubscription(
  wsClient: PublicClient,
  vaultAddress: `0x${string}`,
  onLogs: (logs: Log[]) => void,
  onSubscribeFailed: (errorMsg: string) => void,
): (() => void) | null {
  try {
    const unwatch = wsClient.watchContractEvent({
      address: vaultAddress,
      abi: vaultAbi,
      onLogs: (logs) => void onLogs(logs as unknown as Log[]),
      onError: (error: Error) => {
        logger.error('events:ws_error', { error: error.message });
        onSubscribeFailed(error.message);
      },
    });
    logger.info('events:ws_subscribed', { address: vaultAddress });
    return unwatch;
  } catch (err) {
    logger.error('events:ws_subscribe_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}
