import { describe, expect, it } from 'vitest';
import { GAME_CONFIG } from './game-config';
import type { GameId } from './types';

/** All GameId values used in the history domain */
const ALL_GAME_IDS: GameId[] = ['coin-flip', 'dice-roll', 'higher-lower', 'rock-paper-scissors'];

describe('GAME_CONFIG', () => {
  it('has an entry for every GameId', () => {
    for (const id of ALL_GAME_IDS) {
      expect(GAME_CONFIG).toHaveProperty(id);
    }
  });

  it('each entry has name, iconName, and iconColor', () => {
    for (const id of ALL_GAME_IDS) {
      const config = GAME_CONFIG[id];
      expect(typeof config.name).toBe('string');
      expect(config.name.length).toBeGreaterThan(0);
      expect(typeof config.iconName).toBe('string');
      expect(typeof config.iconColor).toBe('string');
    }
  });

  it('iconColor uses Tailwind text- token format', () => {
    for (const id of ALL_GAME_IDS) {
      expect(GAME_CONFIG[id].iconColor).toMatch(/^text-/);
    }
  });
});
