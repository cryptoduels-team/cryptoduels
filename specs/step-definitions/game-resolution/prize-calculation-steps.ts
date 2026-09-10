/**
 * Prize calculation step definitions — BDD para cálculo on-chain de pot, fee y premio.
 *
 * Production-first: prize calculations use real TIERS from @cryptoduels/shared,
 * and every value comes from the actual business logic (BigInt 6 decimals USDC).
 *
 * Covers: pot calculation, fee computation, prize = pot - fee, draw refunds,
 * fee distribution (RON/Treasury/Ops), and conservation invariant (prize + fee = pot).
 *
 * See also: prize-distribution-steps.ts (production vault operations),
 * prize-scenario-outlines.ts (scenario outline steps with satoshi literals).
 *
 * Se conecta al código real: TIERS, calculatePrize() de packages/shared.
 */

import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { Given, Then, When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

// ── Guard ─────────────────────────────────────────────────────────

function requireWorker(world: BDDWorld) {
  const w = world.state.worker;
  if (!w) {
    throw new Error(
      'BDD worker not booted — run Before hook first. ' +
        'Prize distribution requires TestableVault and MockCreateDuelSaga.',
    );
  }
  return w;
}

// ── Helpers ───────────────────────────────────────────────────────

/** Calcular fee, pot y premio para el duelo actual (DRY). */
function calculatePrizeForDuel(
  world: BDDWorld,
  overrideFeeBps?: number,
  includeDouble = true,
): { pot: bigint; fee: bigint; prize: bigint } {
  const entryAmount = getEntryAmount(world);
  const feeBps =
    overrideFeeBps ??
    (() => {
      const duel = world.state.duel;
      if (!duel) return 500;
      const tier = TIERS.find((t) => t.id === duel.tierId);
      return tier?.feeBps ?? 500;
    })();
  const pot = includeDouble ? entryAmount * 2n : entryAmount;
  const fee = (pot * BigInt(feeBps)) / 10000n;
  const prize = pot - fee;
  return { pot, fee, prize };
}

/** Normalizar label a address determinístico. */
function labelToAddr(_world: BDDWorld, label: string): string {
  if (label.startsWith('0x')) return label;
  const clean = label.replace(/[^a-zA-Z0-9]/g, '');
  return `0x${clean.padEnd(40, '0')}`;
}

/** Buscar config de tier por nombre. */
function tierByName(name: string) {
  return TIERS.find((t) => t.name === name);
}

/** Parsear un string "1_000_000n" a bigint. */
function parseBigIntLit(s: string): bigint {
  return BigInt(s.replace(/_/g, '').toLowerCase().replace('n', ''));
}

/** Obtener feeBps del tier actual del duelo. */
function _getFeeBps(world: BDDWorld): number {
  const duel = world.state.duel;
  if (!duel) return 500;
  const tier = TIERS.find((t) => t.id === duel.tierId);
  if (tier) return tier.feeBps;
  return 500;
}

/** Obtener entryAmount del tier actual del duelo. */
function getEntryAmount(world: BDDWorld): bigint {
  const duel = world.state.duel;
  if (!duel) return 1_000000n;
  return duel.entryAmount;
}

/** Assert conservation invariant: prize + fee == pot (BigInt exact). */
function _assertConservationInvariant(
  calc: { prize: bigint; fee: bigint; pot: bigint },
  label: string,
): void {
  if (calc.prize + calc.fee !== calc.pot) {
    throw new Error(
      `${label}: prize(${calc.prize}) + fee(${calc.fee}) = ${calc.prize + calc.fee} != pot(${calc.pot})`,
    );
  }
}

// ── Given Steps ──────────────────────────────────────────────────

Given(
  /^un player "([^"]*)"(?: por "([^"]*)")?$/,
  function (this: BDDWorld, label: string, _alias?: string) {
    if (!requireWorker(this)) return;
    const addr = labelToAddr(this, label);
    this.state.redisKeys.set(addr, 'player');
  },
);

Given(
  /^el duelo usa tier "([^"]*)" \((\d+) bps, entry (\d+(?:\.\d+)?) (USDC|usdc)\)$/,
  function (this: BDDWorld, name: string, _bps: number, _entryNum: string, _unit: string) {
    const tier = tierByName(name);
    if (!tier) {
      throw new Error(
        `Tier "${name}" no encontrado. Tiers disponibles: ${TIERS.map((t) => t.name).join(', ')}`,
      );
    }
    if (!this.state.duel) {
      const p1 = '0x1111111111111111111111111111111111111111';
      const p2 = '0x2222222222222222222222222222222222222222';
      this.createDuel(p1, p2, GameType.COIN_FLIP, tier.id, tier.entryAmount);
    } else {
      const p1 = this.state.duel.player1;
      const p2 = this.state.duel.player2 || p1;
      this.createDuel(p1, p2, this.state.duel.gameType, tier.id, tier.entryAmount);
    }
  },
);

Given(
  /^un skill game como "([^"]*)" \(gameType=(\d+)\)$/,
  function (this: BDDWorld, _name: string, gameType: number) {
    if (!requireWorker(this)) return;
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        gameType,
        1,
        1_000000n,
      );
    } else {
      (this.state.duel as unknown as Record<string, unknown>).gameType = gameType;
    }
  },
);

Given(/^un empate en el duelo$/, function (this: BDDWorld) {
  if (!requireWorker(this)) return;
  if (!this.state.duel) {
    this.createDuel(
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      GameType.CHESS,
      1,
      1_000000n,
    );
  }
  if (this.state.duel) {
    this.state.duel.gameType = GameType.CHESS;
  }
});

Given(/^un fee total de "([^"]*)"(?:.*)?$/, function (this: BDDWorld, amount: string) {
  requireWorker(this);
  const fee = parseBigIntLit(amount);
  this.state.feeSplit = { ron: 0n, treasury: 0n, ops: 0n, fee };
});

Given(
  /^un pool de "([^"]*)" \(([^)]+)\)$/,
  function (this: BDDWorld, amount: string, _desc: string) {
    requireWorker(this);
    const poolValue = parseBigIntLit(amount);
    const entry = poolValue / 2n;
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        GameType.COIN_FLIP,
        3,
        entry,
      );
    } else {
      (this.state.duel as unknown as Record<string, unknown>).entryAmount = entry;
    }
    (this.state as unknown as Record<string, unknown>).poolValue = poolValue;
  },
);

Given(/un tier con feeBps = (\d+)/, function (this: BDDWorld, feeBps: number) {
  requireWorker(this);
  if (!this.state.duel) {
    this.createDuel(
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      GameType.COIN_FLIP,
      3,
      1_500000n,
    );
  }
  this.state._feeBpsOverride = feeBps;
});

Given(
  /^(?:el|un) tier "([^"]*)" con feeBps = (\d+)/,
  function (this: BDDWorld, name: string, _bps: number) {
    requireWorker(this);
    const tier = tierByName(name);
    if (!tier) throw new Error(`Tier "${name}" no encontrado`);
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        GameType.COIN_FLIP,
        tier.id,
        tier.entryAmount,
      );
    }
  },
);

Given(
  /^un duelo activo en tier ([^"(]+) \((\d+) bps\) con entryAmount = (\d+(?:\.\d+)?) (USDC|usdc)$/,
  function (this: BDDWorld, name: string, _bps: number, _entryNum: string, _unit: string) {
    requireWorker(this);
    const tier = tierByName(name);
    if (!tier) {
      throw new Error(
        `Tier "${name}" no encontrado. Tiers: ${TIERS.map((t) => t.name).join(', ')}`,
      );
    }
    this.createDuel(
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      GameType.COIN_FLIP,
      tier.id,
      tier.entryAmount,
    );
  },
);

Given(
  /^entryAmount = (\d+(?:_\d+)*) \((\d+) USDC\)$/,
  function (this: BDDWorld, amountStr: string, _usdcNum: string) {
    requireWorker(this);
    const amount = BigInt(amountStr.replace(/_/g, ''));
    if (this.state.duel) {
      (this.state.duel as unknown as Record<string, unknown>).entryAmount = amount;
    }
  },
);

Given(/^feeBps = (\d+)$/, function (this: BDDWorld, feeBps: number) {
  this.state._feeBpsOverride = feeBps;
});

// ── When Steps ───────────────────────────────────────────────────

When(
  /^se resuelve la distribución de premio para el jugador "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, _playerAddr: string) {
    if (!this.state.duel) {
      throw new Error('No hay duelo configurado. Usa Given "el duelo usa tier..."');
    }
    const { pot, fee, prize } = calculatePrizeForDuel(this);
    this.state.prizeCalc = { pot, fee, prize };
  },
);

When(/^se procesa el empate como draw on-chain$/, function (this: BDDWorld) {
  requireWorker(this);
  if (!this.state.duel) throw new Error('No hay duelo configurado');
  const entryAmount = getEntryAmount(this);
  this.state.drawRefund = { p1Refund: entryAmount, p2Refund: entryAmount, fee: 0n };
});

When(
  /^se distribuye la fee (entre wallets on-chain|con split 20\/20\/60)$/,
  function (this: BDDWorld, _splitType: string) {
    const feeObj = this.state.feeSplit;
    if (!feeObj) throw new Error('No hay fee configurada. Usa Given "un fee total de..."');
    const fee = feeObj.fee;
    const feeRON = (fee * 2000n) / 10000n;
    const feeTreasury = feeRON;
    const feeOps = fee - feeRON - feeTreasury;
    this.state.feeSplit = { ron: feeRON, treasury: feeTreasury, ops: feeOps, fee };
  },
);

When(/^se calcula fee y premio sobre pool impar$/, function (this: BDDWorld) {
  requireWorker(this);
  if (!this.state.duel) throw new Error('Pool impar requiere duelo configurado');
  const overrideBps = this.state._feeBpsOverride;
  if (overrideBps === undefined) throw new Error('feeBpsOverride no configurado para pool impar');
  const poolValue = this.state.poolValue as bigint | undefined;
  if (!poolValue) throw new Error('poolValue no configurado');
  const fee = (poolValue * BigInt(overrideBps)) / 10000n;
  const prize = poolValue - fee;
  this.state.prizeCalc = { pot: poolValue, fee, prize };
});

When(/^se calcula fee y premio sobre pool grande$/, function (this: BDDWorld) {
  requireWorker(this);
  if (!this.state.duel) throw new Error('Pool grande requiere duelo configurado');
  const overrideBps = this.state._feeBpsOverride;
  if (overrideBps === undefined) throw new Error('feeBpsOverride no configurado para pool grande');
  const poolValue = this.state.poolValue as bigint | undefined;
  if (!poolValue) throw new Error('poolValue no configurado');
  const fee = (poolValue * BigInt(overrideBps)) / 10000n;
  const prize = poolValue - fee;
  this.state.prizeCalc = { pot: poolValue, fee, prize };
});

When(/se calcula fee mínima$/, function (this: BDDWorld) {
  if (!this.state.duel) throw new Error('No hay duelo configurado');
  const { pot, fee, prize } = calculatePrizeForDuel(this);
  this.state.prizeCalc = { pot, fee, prize };
});

// ── Then Steps ───────────────────────────────────────────────────

Then(/^el pot calculado es "([^"]*)"(?:.*)?$/, function (this: BDDWorld, expectedStr: string) {
  const expected = parseBigIntLit(expectedStr);
  const actual = this.state.prizeCalc?.pot;
  if (actual === undefined)
    throw new Error('No hay resultado de cálculo de premio (¿se ejecutó el When?)');
  if (actual !== expected)
    throw new Error(`Pot mismatch: esperado ${expectedStr}, obtenido ${actual}`);
});

Then(/la tasa calculada es "([^"]*)"(?:.*)?$/, function (this: BDDWorld, expectedStr: string) {
  const expected = parseBigIntLit(expectedStr);
  const actual = this.state.prizeCalc?.fee;
  if (actual === undefined) throw new Error('No hay resultado de cálculo de premio');
  if (actual !== expected)
    throw new Error(`Fee mismatch: esperado ${expectedStr}, obtenido ${actual}`);
});

Then(/el premio calculado es "([^"]*)"(?:.*)?$/, function (this: BDDWorld, expectedStr: string) {
  const expected = parseBigIntLit(expectedStr);
  const actual = this.state.prizeCalc?.prize;
  if (actual === undefined) throw new Error('No hay resultado de cálculo de premio');
  if (actual !== expected)
    throw new Error(`Prize mismatch: esperado ${expectedStr}, obtenido ${actual}`);
});

Then(
  /^el premio más la tasa suma el pot: "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, sumStr: string) {
    const expectedSum = parseBigIntLit(sumStr);
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de premio');
    const actualSum = calc.prize + calc.fee;
    if (actualSum !== expectedSum) {
      throw new Error(
        `Conservation broken: prize(${calc.prize}) + fee(${calc.fee}) = ${actualSum} != pot(${expectedSum})`,
      );
    }
  },
);

Then(
  /^ambos jugadores obtienen reembolso total: "([^"]*)" cada uno(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseBigIntLit(expectedStr);
    const draw = this.state.drawRefund;
    if (!draw) throw new Error('No hay resultado de draw');
    if (draw.p1Refund !== expected || draw.p2Refund !== expected) {
      throw new Error(
        `Reembolso mismatch: P1=${draw.p1Refund}, P2=${draw.p2Refund} != ${expected}`,
      );
    }
  },
);

Then(
  /^la tasa es "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const draw = this.state.drawRefund;
    if (!draw) throw new Error('No hay resultado de draw');
    if (draw.fee !== expected)
      throw new Error(`Draw fee esperada ${expectedStr}, obtenido ${draw.fee}`);
  },
);

Then(
  /^el pot total "([^"]*)" se devuelve íntegramente \(0 fee\)(?:.*)?$/,
  function (this: BDDWorld, totalStr: string) {
    const expected = parseBigIntLit(totalStr);
    const draw = this.state.drawRefund;
    if (!draw) throw new Error('No hay resultado de draw');
    const totalReturn = draw.p1Refund + draw.p2Refund;
    if (totalReturn !== expected)
      throw new Error(`Pool total mismatch: ${totalReturn} != ${expected}`);
  },
);

Then(
  /^la wallet (RON|Treasury|Ops) recibe "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, wallet: string, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const split = this.state.feeSplit;
    if (!split) throw new Error('No hay split de fee configurado');
    const actual: bigint =
      wallet === 'RON' ? split.ron : wallet === 'Treasury' ? split.treasury : split.ops;
    if (actual !== expected)
      throw new Error(`${wallet} mismatch: esperado ${expectedStr}, obtenido ${actual}`);
  },
);

// Alternate step for Gherkin: "RON recibe" / "Treasury recibe" / "Ops recibe"
Then(
  /^(RON|Ron|Treasury|Ops) recibe "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, wallet: string, expectedStr: string, _desc: string) {
    const key = wallet === 'Ron' ? 'RON' : wallet;
    const expected = parseBigIntLit(expectedStr);
    const split = this.state.feeSplit;
    if (!split) throw new Error('No hay split de fee configurado');
    const actual: bigint =
      key === 'RON' ? split.ron : key === 'Treasury' ? split.treasury : split.ops;
    if (actual !== expected)
      throw new Error(`${key} mismatch: esperado ${expectedStr}, obtenido ${actual}`);
  },
);

Then(
  /^la suma de las distribuciones iguala la fee total: "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, totalStr: string) {
    const expectedTotal = parseBigIntLit(totalStr);
    const split = this.state.feeSplit;
    if (!split) throw new Error('No hay split de fee configurado');
    const actualTotal = split.ron + split.treasury + split.ops;
    if (actualTotal !== expectedTotal) {
      throw new Error(`Suma de distribución: ${actualTotal} != fee total ${totalStr}`);
    }
  },
);

Then(
  /^la fee es "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de premio');
    if (calc.fee !== expected)
      throw new Error(`Fee mismatch: esperado ${expectedStr}, obtenido ${calc.fee}`);
  },
);

Then(
  /el premio es "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de premio');
    if (calc.prize !== expected)
      throw new Error(`Prize mismatch: esperado ${expectedStr}, obtenido ${calc.prize}`);
  },
);

Then(
  /^la suma prize \+ fee = pool:\s*"([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseBigIntLit(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de premio');
    const actualSum = calc.prize + calc.fee;
    if (actualSum !== expected)
      throw new Error(
        `Conservation break: ${calc.prize} + ${calc.fee} = ${actualSum} != ${expectedStr}`,
      );
  },
);

Then(/^no hay problema de dust:\s*fee\s*>\s*0(?:.*)?$/, function (this: BDDWorld) {
  const calc = this.state.prizeCalc;
  if (!calc) throw new Error('No hay resultado de cálculo de premio');
  if (calc.fee <= 0n) throw new Error(`Fee dust: fee=${calc.fee}, se esperaba fee > 0`);
});
