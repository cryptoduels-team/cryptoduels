import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GAME_NAMES, gameName } from '../src/game-name';

describe('gameName', () => {
  it('returns COIN_FLIP for gameType 1', () => {
    assert.equal(gameName(1), 'COIN_FLIP');
  });

  it('returns DICE for gameType 2', () => {
    assert.equal(gameName(2), 'DICE');
  });

  it('returns HIGHER_LOWER for gameType 3', () => {
    assert.equal(gameName(3), 'HIGHER_LOWER');
  });

  it('returns UNKNOWN for out-of-range game types', () => {
    assert.equal(gameName(0), 'UNKNOWN');
    assert.equal(gameName(4), 'UNKNOWN');
    assert.equal(gameName(255), 'UNKNOWN');
  });

  it('exposes exactly the four documented names', () => {
    assert.deepEqual(GAME_NAMES, ['UNKNOWN', 'COIN_FLIP', 'DICE', 'HIGHER_LOWER']);
  });
});
