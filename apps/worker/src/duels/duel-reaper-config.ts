/**
 * Standalone validation and helpers for DuelReaper configuration.
 *
 * Extracted from DuelReaper to keep the class under 400 lines.
 * Pure functions — no class state dependencies.
 */

import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { logger } from '../logger.js';

/** Zeroed bytes32 value — indicates VRF was never requested. */
export const EMPTY_BYTES32 = `0x${'0'.repeat(64)}`;

/** Set of skill game type IDs for fast lookup. */
const SKILL_TYPES_SET = new Set<number>(SKILL_GAME_TYPES as readonly number[]);

/** @internal — skill game type check extracted from DuelReaper. */
export function isSkillGameType(gameType: number): boolean {
  return SKILL_TYPES_SET.has(gameType);
}

/**
 * Validate reaper config at startup — fail fast on bad values.
 */
export function validateReaperConfig(config: {
  reaperIntervalMs: number;
  reaperInstantTimeoutMs: number;
  reaperSkillTimeoutMs: number;
  reaperEmergencyTimeoutBlocks: number;
  reaperVrfTimeoutBlocks: number;
  fallbackResolveAfterBlocks: number;
  duelExpirationBlocks?: number;
}): void {
  const {
    reaperIntervalMs,
    reaperInstantTimeoutMs,
    reaperSkillTimeoutMs,
    reaperEmergencyTimeoutBlocks,
    reaperVrfTimeoutBlocks,
    fallbackResolveAfterBlocks,
    duelExpirationBlocks,
  } = config;
  if (reaperIntervalMs <= 0) throw new Error('reaperIntervalMs must be positive');
  if (reaperInstantTimeoutMs <= 0) throw new Error('reaperInstantTimeoutMs must be positive');
  if (reaperSkillTimeoutMs <= 0) throw new Error('reaperSkillTimeoutMs must be positive');
  if (reaperEmergencyTimeoutBlocks <= 0)
    throw new Error('reaperEmergencyTimeoutBlocks must be positive');
  if (reaperVrfTimeoutBlocks <= 0) throw new Error('reaperVrfTimeoutBlocks must be positive');
  if (fallbackResolveAfterBlocks <= 0)
    throw new Error('fallbackResolveAfterBlocks must be positive');
  if (duelExpirationBlocks !== undefined && duelExpirationBlocks < 0) {
    throw new Error('duelExpirationBlocks must be >= 0 (0 = disabled)');
  }
  if (reaperIntervalMs >= reaperInstantTimeoutMs) {
    logger.warn('reaper:config_warn', {
      action: 'duel:reaper_config_warn',
      msg: 'reaperIntervalMs >= reaperInstantTimeoutMs — reaper may not detect instant game timeouts promptly',
    });
  }
}
