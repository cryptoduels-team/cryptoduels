/**
 * Shared types for duel resolution commands.
 */

import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import type { DeliveryManager } from '../../ws/delivery-manager.js';
import type { SessionManager } from '../../ws/sessions.js';

export interface DuelResolvedCtx {
  readonly txHash: string;
  readonly logIndex: number;
  /** Block number where the DuelResolved event was emitted */
  readonly blockNumber?: bigint;
  /** Block timestamp (Unix seconds, bigint from viem). The producer converts to ms. */
  readonly blockTimestamp?: bigint | number;
}

export interface DuelResolvedDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
  /** Feature flag: when true, the VRF request lifecycle machine decides
   * whether this callback fulfils the request. When false the legacy guard
   * (RESOLVED skip) is used — unchanged production code. */
  useXstate?: boolean;
}
