/**
 * Termination-event adapters: `DuelCancelled` and `DuelExpired` both clear local
 * duel and matchmaking state through the same command dependencies, so the
 * processor does not need a method per event just to forward them.
 */
import { type GameType, KNOWN_GAME_TYPE_VALUES } from '@cryptoduels/shared/types/duel';
import type { Log } from 'viem';
import type { DuelStateManager } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { toCommandContext } from './command-context.js';
import { handleDuelCancelled } from './commands/cancelled.js';
import { handleDuelExpired } from './commands/expired.js';
import { handleSkillDuelDrawDecidedEvent, handleSkillDuelResolvedEvent } from './skill-handlers.js';
import type {
  DuelCancelledArgs,
  DuelExpiredArgs,
  SkillDuelDrawDecidedArgs,
  SkillDuelResolvedArgs,
} from './types.js';

export interface TerminationDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: SessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly bus?: TypedEventBus;
  readonly deliveryManager?: DeliveryManager;
}

export async function applyDuelCancelled(
  args: DuelCancelledArgs,
  log: Log,
  deps: TerminationDeps,
): Promise<void> {
  await handleDuelCancelled(args, toCommandContext(log), deps);
}

export async function applyDuelExpired(
  args: DuelExpiredArgs,
  log: Log,
  deps: TerminationDeps,
): Promise<void> {
  await handleDuelExpired(args, toCommandContext(log), deps);
}

function toGameType(raw: number | bigint): GameType {
  const n = typeof raw === 'bigint' ? Number(raw) : raw;
  if (!KNOWN_GAME_TYPE_VALUES.has(n)) throw new Error(`Unknown gameType: ${n}`);
  return n as GameType;
}

export interface SkillDeps extends TerminationDeps {
  readonly pongGameManager: unknown;
  readonly pongEndedGames: unknown;
}

export async function applySkillResolved(
  args: SkillDuelResolvedArgs,
  log: Log,
  deps: SkillDeps,
): Promise<void> {
  await handleSkillDuelResolvedEvent(args, log, toGameType(args.gameType), deps as never);
}

export async function applySkillDraw(
  args: SkillDuelDrawDecidedArgs,
  log: Log,
  deps: SkillDeps,
): Promise<void> {
  await handleSkillDuelDrawDecidedEvent(args, log, toGameType(args.gameType), deps as never);
}
