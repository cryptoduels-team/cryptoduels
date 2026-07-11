/**
 * Shared types for duel resolution commands.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { DuelStateManager } from '../../duels/state.js';
import type { TypedEventBus } from '../../infra/event-bus.js';
import type { IMatchmakingQueue } from '../../infra/interfaces.js';
import type { DeliveryManager } from '../../ws/delivery-manager.js';
import type { SessionManager } from '../../ws/sessions.js';
import type { DuelResolvedArgs } from '../types.js';

export interface DuelResolvedCtx {
  readonly txHash: string;
  readonly logIndex: number;
}

export interface DuelResolvedDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
}
