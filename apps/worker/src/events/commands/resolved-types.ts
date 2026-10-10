/**
 * Shared types for duel resolution commands.
 */

import type { Redis } from 'ioredis';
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
  /** Source of this resolution: 'vrf' for VRF callback, 'fallback' for resolveFallback() */
  readonly resolutionSource?: 'vrf' | 'fallback';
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
  /** When present, a per-duel distributed lock serialises this callback against
   * a peer instance working the same duel. Absent in tests and in any caller
   * that has no Redis, in which case the callback runs unguarded as before. */
  redis?: Redis;
}
