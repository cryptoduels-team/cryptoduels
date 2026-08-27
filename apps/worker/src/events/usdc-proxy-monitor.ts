/**
 * USDC proxy monitoring — low-frequency polling for critical proxy events.
 *
 * Monitors the USDC ERC-20 proxy for Upgraded, Paused, and Blacklisted events.
 * Polling via getLogs every N blocks (NOT real-time WS).
 * Separate from the main Vault event loop with its own circuit breaker.
 *
 * @see on-chain-event-listener SKILL.md §USDC Proxy Upgrade Monitoring
 */

import type { AbiEvent, Log } from 'viem';
import { decodeEventLog, parseAbi } from 'viem';
import { logger } from '../logger.js';

/** USDC proxy ABI events we care about. */
const USDC_PROXY_ABI = parseAbi([
  'event Upgraded(address implementation)',
  'event Pause()',
  'event Unpause()',
  'event Blacklisted(address indexed account)',
]);

/** Handler callbacks for detected proxy events. */
export interface UsdcProxyHandlers {
  onUpgraded?(newImpl: `0x${string}`): void;
  onPaused?(): void;
  onUnpaused?(): void;
  onBlacklisted?(account: `0x${string}`): void;
}

/**
 * Process a batch of USDC proxy logs through event decoding.
 *
 * This is the core processing function — simple and testable.
 * Returns nothing; side effects are via handler callbacks and logging.
 */
export function processUsdcProxyLogs(
  logs: Log[],
  handlers: UsdcProxyHandlers,
): void {
  for (const log of logs) {
    try {
      const decoded = decodeEventLog({
        abi: USDC_PROXY_ABI,
        data: log.data,
        topics: log.topics.filter((t): t is `0x${string}` => t !== null) as [
          `0x${string}`,
          ...`0x${string}`[],
        ],
      });

      switch (decoded.eventName) {
        case 'Upgraded': {
          const impl = decoded.args?.implementation as `0x${string}`;
          logger.error('usdc:proxy_upgraded', {
            action: 'usdc_proxy_upgraded',
            newImplementation: impl,
            blockNumber: log.blockNumber?.toString() ?? 'unknown',
          });
          handlers.onUpgraded?.(impl);
          break;
        }
        case 'Pause':
          logger.warn('usdc:proxy_paused', {
            action: 'usdc_proxy_paused',
            blockNumber: log.blockNumber?.toString() ?? 'unknown',
          });
          handlers.onPaused?.();
          break;
        case 'Unpause':
          logger.info('usdc:proxy_unpaused', {
            action: 'usdc_proxy_unpaused',
            blockNumber: log.blockNumber?.toString() ?? 'unknown',
          });
          handlers.onUnpaused?.();
          break;
        case 'Blacklisted': {
          const account = decoded.args?.account as `0x${string}`;
          logger.warn('usdc:account_blacklisted', {
            action: 'usdc_account_blacklisted',
            account,
            blockNumber: log.blockNumber?.toString() ?? 'unknown',
          });
          handlers.onBlacklisted?.(account);
          break;
        }
      }
    } catch {
      // Decode failure — skip log, continue processing others.
      logger.debug('usdc:decode_failed', {
        logIndex: log.logIndex,
      });
    }
  }
}