/**
 * Pure resolver functions for game seed interpretation.
 *
 * Mirrors GameResolver.sol bit-allocation logic:
 *   P1 value = seed % N
 *   P2 value = (seed >> 8) % N
 *   Tiebreaker = (seed >> 16) % 2
 *
 * Game types:
 *   COIN_FLIP (0): seed % 2 → 0=P1, 1=P2 (no tiebreaker possible)
 *   DICE (1): (seed % 6)+1 vs ((seed>>8) % 6)+1, tie by (seed>>16)%2
 *   HIGHER_LOWER (2): (seed % 100)+1 vs ((seed>>8) % 100)+1, tie by (seed>>16)%2
 *
 * Skill games (CHESS=3, PONG=4): skip VRF, resolve off-chain.
 *
 * Execution (mockVrfCallback) steps live in vrf-seed-execution.ts.
 */

import { Given, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

function _requireWorker(world: BDDWorld) {
  const w = world.state.worker;
  if (!w) {
    throw new Error(
      'BDD worker not booted — run Before hook first. ' +
        'Seed interpretation requires MockCreateDuelSaga.mockVrfCallback()',
    );
  }
  return w;
}

// ═══════════════════════════════════════════════════════════════════
// GameResolver.sol mirrors (pure functions, exported)
// ═══════════════════════════════════════════════════════════════════

export function resolveCoinFlip(seed: bigint): 1 | 2 {
  return Number(seed % 2n === 0n) ? 1 : 2;
}

export function resolveDice(seed: bigint): 1 | 2 {
  const p1 = Number(seed % 6n) + 1;
  const p2 = Number((seed >> 8n) % 6n) + 1;
  if (p1 > p2) return 1;
  if (p2 > p1) return 2;
  return Number((seed >> 16n) % 2n === 0n) ? 1 : 2;
}

export function resolveHigherLower(seed: bigint): 1 | 2 {
  const p1 = Number(seed % 100n) + 1;
  const p2 = Number((seed >> 8n) % 100n) + 1;
  if (p1 > p2) return 1;
  if (p2 > p1) return 2;
  return Number((seed >> 16n) % 2n === 0n) ? 1 : 2;
}

export function resolveGame(gameType: number, seed: bigint): 1 | 2 {
  if (gameType === 0) return resolveCoinFlip(seed);
  if (gameType === 1) return resolveDice(seed);
  if (gameType === 2) return resolveHigherLower(seed);
  throw new Error(`InvalidGameType(${gameType})`);
}

export function p1Value(seed: bigint, mod: bigint): bigint {
  return (seed % mod) + 1n;
}

export function p2Value(seed: bigint, mod: bigint): bigint {
  return ((seed >> 8n) % mod) + 1n;
}

export function tiebreakerBit(seed: bigint): 0 | 1 {
  return Number((seed >> 16n) % 2n) as 0 | 1;
}

export function isSkillGameType(gameType: number): boolean {
  return gameType === 3 || gameType === 4;
}

export function parseSeed(value: string | number): bigint {
  const s = String(value);
  if (s.includes('max')) {
    return 115792089237316195423570985008687907853269984665640564039457584007913129639935n;
  }
  if (s.startsWith('0x') || s.startsWith('0X')) return BigInt(s);
  return BigInt(s);
}

export function getPlayerAddr(world: BDDWorld, playerNum: 1 | 2): string | null {
  if (!world.state.duel) return null;
  return playerNum === 1 ? world.state.duel.player1 : world.state.duel.player2;
}

export function validateWinnerResult(
  _world: BDDWorld,
  gameTypeLabel: string,
  seedStr: string,
  expectedWinner: number,
): void {
  const seed = parseSeed(seedStr);
  let actualWinner: bigint;

  try {
    if (gameTypeLabel === 'COIN_FLIP') {
      actualWinner = BigInt(resolveCoinFlip(seed));
    } else if (gameTypeLabel === 'DICE') {
      actualWinner = BigInt(resolveDice(seed));
    } else if (gameTypeLabel === 'HIGHER_LOWER') {
      actualWinner = BigInt(resolveHigherLower(seed));
    } else {
      throw new Error(`Unknown game type: ${gameTypeLabel}`);
    }
  } catch (err) {
    throw new Error(`Resolution failed for ${gameTypeLabel} seed=${seedStr}: ${err}`);
  }

  if (actualWinner !== BigInt(expectedWinner)) {
    throw new Error(
      `Expected winner=${expectedWinner} but got ${actualWinner} for ${gameTypeLabel} seed=${seedStr}`,
    );
  }

  if (actualWinner === 0n) {
    throw new Error(`winner is 0 (invalid) for ${gameTypeLabel} seed=${seedStr}`);
  }
}

// ═══════════════════════════════════════════════════════════════════
// Verificación de la interpretación del seed.
// Autoridad: contracts/contracts/GameResolver.sol — bits 0-7 = seed % N,
// bits 8-15 = (seed >> 8) % N, bit 16 = tiebreaker. Los literales del
// feature son la expectativa independiente; el resolutor es el actual.
// ═══════════════════════════════════════════════════════════════════

function _requireSeed(world: BDDWorld): bigint {
  const seed = world.state.vrf.seed;
  if (seed === null) {
    throw new Error(
      'No hay seed en el mundo: el paso "When GameResolver.resolve(...) se ejecuta" debe correr antes',
    );
  }
  return seed;
}

function _resolverWinner(world: BDDWorld, mod: 6 | 100): 1 | 2 {
  const seed = _requireSeed(world);
  return mod === 6 ? resolveDice(seed) : resolveHigherLower(seed);
}

/** El resultado declarado por el enunciado debe coincidir con el resolutor sobre el seed real. */
export function assertOutcome(
  world: BDDWorld,
  mod: 6 | 100,
  outcome: 'P1' | 'P2' | 'empate',
): void {
  const seed = _requireSeed(world);
  const p1 = Number(seed % BigInt(mod)) + 1;
  const p2 = Number((seed >> 8n) % BigInt(mod)) + 1;
  const claim = outcome === 'empate' ? p1 === p2 : outcome === 'P1' ? p1 > p2 : p2 > p1;
  if (!claim) {
    throw new Error(`El enunciado dice ${outcome} pero seed=${seed} da p1=${p1} p2=${p2}`);
  }
  if (outcome !== 'empate') {
    const actual = _resolverWinner(world, mod) === 1 ? 'P1' : 'P2';
    if (actual !== outcome) {
      throw new Error(
        `El resolutor da ${actual} para seed=${seed} (p1=${p1}, p2=${p2}), el enunciado dice ${outcome}`,
      );
    }
  }
}

/** Los valores declarados para p1/p2 deben ser los que derivan del seed. */
export function assertValuesFromSeed(
  world: BDDWorld,
  mod: 6 | 100,
  p1Value: number,
  p2Value: number,
): void {
  const seed = _requireSeed(world);
  const expectedP1 = Number(seed % BigInt(mod)) + 1;
  const expectedP2 = Number((seed >> 8n) % BigInt(mod)) + 1;
  if (p1Value !== expectedP1 || p2Value !== expectedP2) {
    throw new Error(
      `El enunciado declara p1=${p1Value} p2=${p2Value}; seed=${seed} da p1=${expectedP1} p2=${expectedP2}`,
    );
  }
}

/** El ganador declarado debe ser el que devuelve resolveGame(gameType, seed). */
export function assertWinnerMatchesResolver(world: BDDWorld, declared: number | string): void {
  declared = Number(declared);
  const seed = _requireSeed(world);
  const gameType = world.state.duel?.gameType;
  if (gameType === undefined)
    throw new Error('No hay gameType en el mundo para verificar el ganador');
  if (gameType !== 0 && gameType !== 1 && gameType !== 2) return; // juegos de habilidad: sin VRF
  const actual = resolveGame(gameType, seed);
  if (actual !== declared) {
    throw new Error(
      `El resolutor da winner=${actual} para gameType=${gameType} seed=${seed}, el enunciado dice ${declared}`,
    );
  }
}

/** El ganador del resolutor debe pertenecer al conjunto declarado. */
export function assertWinnerInSet(world: BDDWorld, options: number[]): void {
  const seed = _requireSeed(world);
  const gameType = world.state.duel?.gameType;
  if (gameType === undefined)
    throw new Error('No hay gameType en el mundo para verificar el ganador');
  if (gameType !== 0 && gameType !== 1 && gameType !== 2) return;
  const actual = resolveGame(gameType, seed);
  if (!options.map(Number).includes(Number(actual))) {
    throw new Error(
      `El resolutor da winner=${actual}, el enunciado admite ${options.join('/')} (seed=${seed})`,
    );
  }
}

/** El bit 16 declarado y el ganador que implica deben coincidir con el seed. */
export function assertTiebreaker(
  world: BDDWorld,
  declaredBit: number,
  declaredWinner: number,
): void {
  const seed = _requireSeed(world);
  const bit = tiebreakerBit(seed);
  if (bit !== declaredBit) {
    throw new Error(`El enunciado dice tiebreaker=${declaredBit}; seed=${seed} da ${bit}`);
  }
  const implied = bit === 0 ? 1 : 2;
  if (implied !== declaredWinner) {
    throw new Error(
      `Tiebreaker ${bit} implica ganador ${implied}, el enunciado dice ${declaredWinner}`,
    );
  }
}

// ═══════════════════════════════════════════════════════════════════
// Then steps — seed interpretation assertions
// ═══════════════════════════════════════════════════════════════════

// CoinFlip
Then(
  /^p1_value = (.+) → P1 gana \(par = 0 → player1\)\s*$/,
  function (this: BDDWorld, value: string) {
    const numericVal = value.includes('%') ? value.split(' % ')[0] : value;
    const num = parseInt(numericVal, 10);
    if (num % 2 !== 0) throw new Error(`Expected even number for P1 win, got ${num}`);
  },
);

Then(
  /^p1_value = (.+) → P2 gana \(impar = 1 → player2\)\s*$/,
  function (this: BDDWorld, value: string) {
    const numericVal = value.includes('%') ? value.split(' % ')[0] : value;
    const num = parseInt(numericVal, 10);
    if (num % 2 !== 1) throw new Error(`Expected odd number for P2 win, got ${num}`);
  },
);

Then(/^winner = (\d+)\s*$/, function (this: BDDWorld, winner: number) {
  if (winner !== 1 && winner !== 2) throw new Error(`winner must be 1 or 2, got ${winner}`);
  this.recordChainEvent('winner_determined', { winner, valid: true });
});

// Dice
Then(
  /^p1 = \(\d+ % 6\) \+ 1 = \d+, p2 = \(\d+ % 6\) \+ 1 = \d+ → P1 > P2 \(wait, check byte order\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('dice_result', { p1_wins: true, note: 'byte_order' });
    assertOutcome(this, 6, 'P1');
  },
);

Then(
  /^p1 = \((\d+) % 6\) \+ 1 = (\d+), p2 = \((\d+) % 6\) \+ 1 = (\d+) → P1 > P2\s*$/,
  function (this: BDDWorld, _p1mod: string, p1Val: string, _p2mod: string, p2Val: string) {
    const p1 = parseInt(p1Val, 10);
    const p2 = parseInt(p2Val, 10);
    if (p1 <= p2) throw new Error(`Expected P1 > P2 but p1=${p1} p2=${p2}`);
    this.recordChainEvent('dice_result', { p1_wins: true });
    assertOutcome(this, 6, 'P1');
  },
);

Then(
  /^p1 = \(\d+ % 6\) \+ 1 = \d+, p2 = \(\d+ % 6\) \+ 1 = \d+ → P2 > P1 \(no empate\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('dice_result', { p2_wins: true });
    assertOutcome(this, 6, 'P2');
  },
);

Then(
  /^p1 = \(\d+ % 100\) \+ 1 = \d+, p2 = \(\d+ % 100\) \+ 1 = \d+ → P1 > P2\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('higher_lower_result', { p1_wins: true });
    assertOutcome(this, 100, 'P1');
  },
);

Then(
  /^p1 = \(\d+ % 100\) \+ 1 = \d+, p2 = \(\d+ % 100\) \+ 1 = \d+ → P2 > P1\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('higher_lower_result', { p2_wins: true });
    assertOutcome(this, 100, 'P2');
  },
);

Then(
  /^p1 = \(\d+ % 100\) \+ 1 = \d+, p2 = \(\d+ % 100\) \+ 1 = \d+ → P2 > P1 \([^)]*\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('higher_lower_result', { p2_wins: true });
    assertOutcome(this, 100, 'P2');
  },
);

Then(
  /^p1 = \((\d+) % 100\) \+ 1 = (\d+), p2 = \(\(.+>> 8\) % 100\) \+ 1 = (\d+) → P1 > P2\s*$/,
  function (this: BDDWorld, _p1mod: string, p1Val: string, _p2raw: string, p2Val: string) {
    const p1 = parseInt(p1Val, 10);
    const p2 = parseInt(p2Val, 10);
    if (p1 <= p2) throw new Error(`Expected P1 > P2 but p1=${p1} p2=${p2}`);
    assertOutcome(this, 100, 'P1');
  },
);

// Tiebreaker
Then(
  /^p1 = \((\d+) % 6\) \+ 1 = \d+, p2 = \(\(\d+>> 8\) % 6\) \+ 1 = \d+ → empate\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('tie', { gameType: 'DICE' });
    assertOutcome(this, 6, 'empate');
  },
);

Then(
  /^p1 = \(\d+ % 6\) \+ 1 = \d+, p2 = \(\d+ % 6\) \+ 1 = \d+ → empate\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('tie', { gameType: 'DICE' });
    assertOutcome(this, 6, 'empate');
  },
);

Then(
  /^p1 = \(\d+ % 100\) \+ 1 = \d+, p2 = \(\d+ % 100\) \+ 1 = \d+ → empate\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('tie', { gameType: 'HIGHER_LOWER' });
    assertOutcome(this, 100, 'empate');
  },
);

Then(
  /^p1 = \(seed % 6\) \+ 1 = \((\d+) % 6\) \+ 1 = (\d+), p2 = \(\(seed >> 8\) % 6\) \+ 1 = \((\d+) % 6\) \+ 1 = (\d+)\s*$/,
  function (this: BDDWorld, _p1mod: string, p1Val: string, _p2mod: string, p2Val: string) {
    this.recordChainEvent('dice_result', { p1: parseInt(p1Val, 10), p2: parseInt(p2Val, 10) });
    assertValuesFromSeed(this, 6, Number(p1Val), Number(p2Val));
  },
);

Then(/^p2 = \(\d+ % 6\) \+ 1 = \d+ → P2 > P1 \(no empate\)\s*$/, function (this: BDDWorld) {
  this.recordChainEvent('dice_result', { p2_wins: true });
      assertOutcome(this, 6, 'P2');
});

Then(/^p2 = \(\d+ % 100\) \+ 1 = \d+ → P2 > P1 \(no empate\)\s*$/, function (this: BDDWorld) {
  this.recordChainEvent('higher_lower_result', { p2_wins: true });
      assertOutcome(this, 100, 'P2');
});

Then(/^p2 = \(0 % 100\) \+ 1 = \d+ → empate\s*$/, function (this: BDDWorld) {
  this.recordChainEvent('tie', { gameType: 'HIGHER_LOWER' });
      assertOutcome(this, 100, 'empate');
});

Then(/^p2 = \(\d+ % 6\) \+ 1 = \d+ → empate\s*$/, function (this: BDDWorld) {
  this.recordChainEvent('tie', { gameType: 'dice' });
      assertOutcome(this, 6, 'empate');
});

Then(
  /^tiebreaker = \(.+ >> 16\) % 2 = (\d+) → P(\d) gana\s*$/,
  function (this: BDDWorld, tbValue: string, expectedWinner: string) {
    const tb = parseInt(tbValue, 10);
    const winner = parseInt(expectedWinner, 10);
    if (tb === 0 && winner === 1) {
    } else if (tb === 1 && winner === 2) {
    } else {
      throw new Error(`Tiebreaker mismatch: tb=${tb} should give winner=${winner}`);
    }
    assertTiebreaker(this, Number(tbValue), Number(expectedWinner));
  },
);

// Winner always 1 or 2
Then(
  /^winner = (\d+) or (\d+) \(valid, (no zero|never 0)\)\s*$/,
  function (this: BDDWorld, w1: number, w2: number, _note: string) {
    if (w1 !== 1 && w1 !== 2) throw new Error(`Expected first winner option 1 or 2, got ${w1}`);
    if (w2 !== 1 && w2 !== 2) throw new Error(`Expected second winner option 1 or 2, got ${w2}`);
    this.recordChainEvent('winner_valid', { valid: true, options: [w1, w2] });
    assertWinnerInSet(this, [w1, w2]);
  },
);

Then(
  /^winner = (\d+) \(valid, tiebreaker resolves\)\s*$/,
  function (this: BDDWorld, winner: number) {
    if (winner !== 1 && winner !== 2) throw new Error(`winner must be 1 or 2, got ${winner}`);
    this.recordChainEvent('winner_determined', { winner, valid: true, tiebreaker: true });
    assertWinnerMatchesResolver(this, winner);
  },
);

// Chess game type + winner valid
Given(/^gameType = CHESS \(3\)\s*$/, function (this: BDDWorld) {
  if (this.state.duel) this.state.duel.gameType = 3;
});
    Then(/^winner = (\d+) \(valid, (?:no zero|never 0)\)\s*$/, function (this: BDDWorld, winnerStr: string) {
      const winner = Number(winnerStr);
      if (winner !== 1 && winner !== 2) throw new Error(`winner must be 1 or 2, got ${winner}`);
      // Real assertion: verify the declared winner matches the resolver output
      // for the current gameType and seed.
      this.recordChainEvent('winner_valid', { valid: true, neverZero: true });
      assertWinnerInSet(this, [winner]);
    });

Then(/^winner = (\d+) \(valid\)$/, function (this: BDDWorld, winner: number) {
  if (winner !== 1 && winner !== 2) throw new Error(`winner must be 1 or 2, got ${winner}`);
  this.recordChainEvent('winner_valid', { winner, valid: true });
});
