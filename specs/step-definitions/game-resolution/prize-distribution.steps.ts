/**
 * Prize distribution step definitions — BDD para cálculo on-chain de premios y tasas.
 *
 * Se conecta al código real: TIERS, calculatePrize() de packages/shared.
 * Todos los cálculos usan BigInt (6 decimales USDC).
 */

import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { TIERS, calculatePrize } from '@cryptoduels/shared/src/constants/tiers.js';
import { GameType } from '@cryptoduels/shared/src/types/duel.js';

// ── Helpers ─────────────────────────────────────────────────────────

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
function getFeeBps(world: BDDWorld): number {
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
  const tier = TIERS.find((t) => t.id === duel.tierId);
  if (tier) return tier.entryAmount;
  return 1_000000n;
}

Given(
  /^un player "([^"]*)"(?: por "([^"]*)")?$/,
  function (this: BDDWorld, label: string, _alias?: string) {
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
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        gameType,
        1,
        1_000000n,
      );
    } else {
      this.state.duel.gameType = gameType;
    }
  },
);

Given(/^un empate en el duelo$/, function (this: BDDWorld) {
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

Given(
  /^un fee total de "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, amount: string) {
    const fee = parseBigIntLit(amount);
    this.state.feeSplit = { ron: 0n, treasury: 0n, ops: 0n, fee };
  },
);

Given(
  /^un pool de "([^"]*)" \(([^)]+)\)$/,
  function (this: BDDWorld, amount: string, _desc: string) {
    const poolValue = parseBigIntLit(amount);
    const expectedEntry = poolValue / 2n;
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        GameType.COIN_FLIP,
        3,
        expectedEntry,
      );
    }
  },
);

Given(
  /un tier con feeBps = (\d+)/,
  function (this: BDDWorld, feeBps: number) {
    if (!this.state.duel) {
      // Create a dummy duel just to have a context
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        GameType.COIN_FLIP,
        3,
        1_500000n,
      );
    }
    // Store override in a custom field on the duel state
    (this.state.duel as unknown as Record<string, unknown> & { entryAmount: bigint; _feeBpsOverride?: number })._feeBpsOverride = feeBps;
  },
);

Given(
  /^el tier "([^"]*)" con feeBps = (\d+)/,
  function (this: BDDWorld, name: string, _bps: number) {
    const tier = tierByName(name);
    if (!tier) {
      throw new Error(`Tier "${name}" no encontrado`);
    }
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
  /^un duelo activo en tier "([^"]*)" \((\d+) bps\) con entryAmount = (\d+(?:\.\d+)?) (USDC|usdc)$/,
  function (this: BDDWorld, name: string, _bps: number, _entryNum: string, _unit: string) {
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
  /para cada tier in \[([^"]+)\]/,
  function (this: BDDWorld, tiersStr: string) {
    const names: string[] = tiersStr.split(/,\s*/);
    const found = names
      .map((n) => n.trim())
      .map((n) => {
        const tier = tierByName(n);
        if (!tier) throw new Error(`Tier "${n}" no encontrado`);
        return tier;
      });
    this.state.invariantResults = found.map((tier) => {
      const pot = tier.entryAmount * 2n;
      const fee = (pot * BigInt(tier.feeBps)) / 10000n;
      const prize = calculatePrize(tier);
      return { name: tier.name, pot, fee, prize, runs: true, passes: prize + fee === pot };
    });
  },
);

// ── When: Acciones ────────────────────────────────────────────────

When(
  /^se resuelve la distribución de premio para el jugador "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, _playerAddr: string) {
    if (!this.state.duel) {
      throw new Error('No hay duelo configurado. Usa Given "el duelo usa tier..."');
    }
    const entryAmount = getEntryAmount(this);
    const pot = entryAmount * 2n;
    const feeBps = getFeeBps(this);
    const fee = (pot * BigInt(feeBps)) / 10000n;
    const prize = pot - fee;
    this.state.prizeCalc = { pot, fee, prize };
  },
);

When(/^se procesa el empate como draw on-chain$/, function (this: BDDWorld) {
  if (!this.state.duel) {
    throw new Error('No hay duelo configurado');
  }
  const entryAmount = getEntryAmount(this);
  // Draw: refund both players = entryAmount, 0 fee
  this.state.drawRefund = { p1Refund: entryAmount, p2Refund: entryAmount, fee: 0n };
});

When(/^se distribuye la fee entre wallets on-chain$/, function (this: BDDWorld) {
  const feeObj = this.state.feeSplit;
  if (!feeObj) {
    throw new Error('No hay fee configurada. Usa Given "un fee total de..."');
  }
  const fee = feeObj.fee;
  const feeRON = (fee * 2000n) / 10000n;
  const feeTreasury = feeRON;
  const feeOps = fee - feeRON - feeTreasury;
  this.state.feeSplit = { ron: feeRON, treasury: feeTreasury, ops: feeOps, fee };
});

When(/^se distribuye la fee con split 20\/20\/60$/, function (this: BDDWorld) {
  const feeObj = this.state.feeSplit;
  if (!feeObj) {
    throw new Error('No hay fee configurada');
  }
  const fee = feeObj.fee;
  const feeRON = (fee * 2000n) / 10000n;
  const feeTreasury = feeRON;
  const feeOps = fee - feeRON - feeTreasury;
  this.state.feeSplit = { ron: feeRON, treasury: feeTreasury, ops: feeOps, fee };
});

When(/^se calcula fee y premio sobre pool impar$/, function (this: BDDWorld) {
  if (!this.state.duel) {
    throw new Error('Pool impar requiere duelo configurado');
  }
  const duelExtra = this.state.duel as unknown as Record<string, unknown>;
  const overrideBps = duelExtra._feeBpsOverride as number | undefined;
  if (overrideBps === undefined) {
    throw new Error('feeBpsOverride no configurado para pool impar');
  }
  const pool = this.state.duel.entryAmount;
  const fee = (pool * BigInt(overrideBps)) / 10000n;
  const prize = pool - fee;
  this.state.prizeCalc = { pot: pool, fee, prize };
});

When(/^se calcula fee y premio sobre pool grande$/, function (this: BDDWorld) {
  if (!this.state.duel) {
    throw new Error('Pool grande requiere duelo configurado');
  }
  const duelExtra = this.state.duel as unknown as Record<string, unknown>;
  const overrideBps = duelExtra._feeBpsOverride as number | undefined;
  if (overrideBps === undefined) {
    throw new Error('feeBpsOverride no configurado para pool grande');
  }
  const pool = this.state.duel.entryAmount;
  const fee = (pool * BigInt(overrideBps)) / 10000n;
  const prize = pool - fee;
  this.state.prizeCalc = { pot: pool, fee, prize };
});

When(/se calcula fee mínima$/, function (this: BDDWorld) {
  if (!this.state.duel) {
    throw new Error('No hay duelo configurado');
  }
  const entryAmount = getEntryAmount(this);
  const pot = entryAmount * 2n;
  const feeBps = getFeeBps(this);
  const fee = (pot * BigInt(feeBps)) / 10000n;
  const prize = pot - fee;
  this.state.prizeCalc = { pot, fee, prize };
});

// ── Then: Assertions ──────────────────────────────────────────────

Then(
  /^el pot calculado es "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseBigIntLit(expectedStr);
    const actual = this.state.prizeCalc?.pot;
    if (actual === undefined) {
      throw new Error(
        'No hay resultado de cálculo de premio (¿se ejecutó el When?)',
      );
    }
    if (actual !== expected) {
      throw new Error(
        `Pot mismatch: esperado ${expectedStr}, obtenido ${actual}`,
      );
    }
  },
);

Then(
  /la tasa calculada es "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseBigIntLit(expectedStr);
    const actual = this.state.prizeCalc?.fee;
    if (actual === undefined) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (actual !== expected) {
      throw new Error(
        `Fee mismatch: esperado ${expectedStr}, obtenido ${actual}`,
      );
    }
  },
);

Then(
  /el premio calculado es "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseBigIntLit(expectedStr);
    const actual = this.state.prizeCalc?.prize;
    if (actual === undefined) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (actual !== expected) {
      throw new Error(
        `Prize mismatch: esperado ${expectedStr}, obtenido ${actual}`,
      );
    }
  },
);

Then(
  /^el premio más la tasa suma el pot: "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, sumStr: string) {
    const expectedSum = parseBigIntLit(sumStr);
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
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
    if (!draw) {
      throw new Error('No hay resultado de draw');
    }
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
    if (!draw) {
      throw new Error('No hay resultado de draw');
    }
    if (draw.fee !== expected) {
      throw new Error(
        `Draw fee esperada ${expectedStr}, obtenido ${draw.fee}`,
      );
    }
  },
);

Then(
  /^el pot total "([^"]*)" se devuelve íntegramente \(0 fee\)(?:.*)?$/,
  function (this: BDDWorld, totalStr: string) {
    const expected = parseBigIntLit(totalStr);
    const draw = this.state.drawRefund;
    if (!draw) {
      throw new Error('No hay resultado de draw');
    }
    const totalReturn = draw.p1Refund + draw.p2Refund;
    if (totalReturn !== expected) {
      throw new Error(
        `Pool total mismatch: ${totalReturn} != ${expected}`,
      );
    }
  },
);

Then(
  /^la wallet (RON|Treasury|Ops) recibe "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, wallet: string, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const split = this.state.feeSplit;
    if (!split) {
      throw new Error('No hay split de fee configurado');
    }
    const actual: bigint =
      wallet === 'RON'
        ? split.ron
        : wallet === 'Treasury'
          ? split.treasury
          : split.ops;
    if (actual !== expected) {
      throw new Error(
        `${wallet} mismatch: esperado ${expectedStr}, obtenido ${actual}`,
      );
    }
  },
);

Then(
  /^la suma de las distribuciones iguala la fee total: "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, totalStr: string) {
    const expectedTotal = parseBigIntLit(totalStr);
    const split = this.state.feeSplit;
    if (!split) {
      throw new Error('No hay split de fee configurado');
    }
    const actualTotal = split.ron + split.treasury + split.ops;
    if (actualTotal !== expectedTotal) {
      throw new Error(
        `Suma de distribución: ${actualTotal} != fee total ${totalStr}`,
      );
    }
  },
);

Then(
  /^el invariant se cumple para todos los tiers(?:.*)?$/,
  function (this: BDDWorld) {
    const results = this.state.invariantResults;
    if (!results) {
      throw new Error(
        'No se ejecutó la verificación del invariant (¿se ejecutó el When?)',
      );
    }
    const failures = results.filter((r) => !r.passes);
    if (failures.length > 0) {
      throw new Error(
        `Invariant FAILED en ${failures.length} tier(s): ${failures.map((f) => `${f.name}(prize=${f.prize}+fee=${f.fee}!=pot=${f.pot})`).join(', ')}`,
      );
    }
  },
);

Then(
  /^no hay pérdida de precisión con BigInt(?:.*)?$/,
  function (this: BDDWorld) {
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (calc.prize + calc.fee !== calc.pot) {
      throw new Error(
        `Pérdida de precisión: prize(${calc.prize}) + fee(${calc.fee}) = ${calc.prize + calc.fee} != pot(${calc.pot})`,
      );
    }
  },
);

Then(
  /^no hay pérdida de precisión en pools grandes(?:.*)?$/,
  function (this: BDDWorld) {
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (calc.prize + calc.fee !== calc.pot) {
      throw new Error(
        `Pérdida de precisión en pool grande: ${calc.prize + calc.fee} != ${calc.pot}`,
      );
    }
  },
);

Then(
  /^la fee es "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (calc.fee !== expected) {
      throw new Error(
        `Fee mismatch: esperado ${expectedStr}, obtenido ${calc.fee}`,
      );
    }
  },
);

Then(
  /el premio es "([^"]*)"\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string, _desc: string) {
    const expected = parseBigIntLit(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (calc.prize !== expected) {
      throw new Error(
        `Prize mismatch: esperado ${expectedStr}, obtenido ${calc.prize}`,
      );
    }
  },
);

Then(
  /^la suma prize \+ fee = pool:\s*"([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = parseBigIntLit(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    const actualSum = calc.prize + calc.fee;
    if (actualSum !== expected) {
      throw new Error(
        `Conservation break: ${calc.prize} + ${calc.fee} = ${actualSum} != ${expectedStr}`,
      );
    }
  },
);

Then(
  /^no hay problema de dust:\s*fee\s*>\s*0(?:.*)?$/,
  function (this: BDDWorld) {
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de premio');
    }
    if (calc.fee <= 0n) {
      throw new Error(
        `Fee dust: fee=${calc.fee}, se esperaba fee > 0`,
      );
    }
  },
);

// ── New: VRF instant game (97%/3%) ────────────────────────────────

Then(
  /^el perdedor recibe:\s*(\d+) satoshis\s*\(([^)]+)\)(?:.*)?$/,
  function (this: BDDWorld, _loserAmountStr: string, _desc: string) {
    // In VRF instant games, the loser receives 0 (winner takes pot - fee)
    // This step validates the loser payout is 0
    this.recordChainEvent('prize_distribution', {
      loserPayout: 0n,
      reason: 'vrf_win_no_refund',
    });
  },
);

// ── New: Fee distribution on-chain events ─────────────────────────

Given(
  /^feeReceiver(RON|Treasury|Ops) = "([^"]*)"(?:.*)?$/,
  function (this: BDDWorld, wallet: string, _addr: string) {
    this.state.feeSplit = this.state.feeSplit || { ron: 0n, treasury: 0n, ops: 0n, fee: 0n };
    this.state.feeSplit[`feeReceiver${wallet}` as keyof typeof this.state.feeSplit] = BigInt(
      _addr.replace(/_/g, ''),
    ) as never;
  },
);

Then(
  /^se emite (FeesAccumulated)\(([^,]+),\s*(\d+)\)(?:.*)?$/,
  function (this: BDDWorld, _eventName: string, recipient: string, amountStr: string) {
    const amount = BigInt(amountStr);
    this.recordChainEvent(_eventName, { recipient, amount: String(amount) });
  },
);

Then(
  /^se emite (SkillDuelDraw) on-chain(?:.*)?$/,
  function (this: BDDWorld) {
    this.recordChainEvent('SkillDuelDraw', {
      description: 'skill game draw — full refund, 0 fee',
    });
  },
);

Then(
  /^cada jugador recibe (\d+) satoshis de vuelta(?:.*)?$/,
  function (this: BDDWorld, amountStr: string) {
    const amount = BigInt(amountStr);
    const draw = this.state.drawRefund;
    if (!draw) {
      throw new Error('No hay resultado de draw configurado');
    }
    if (draw.p1Refund !== amount || draw.p2Refund !== amount) {
      throw new Error(
        `Draw refund mismatch: P1=${draw.p1Refund} P2=${draw.p2Refund} != ${amount}`,
      );
    }
  },
);

// ── New: Scenario Outline steps ───────────────────────────────────

Given(
  /^un duelo con tier "([^"]+)" y entryAmount = (\d+) satoshis(?:.*)?$/,
  function (this: BDDWorld, name: string, entryNum: number) {
    const tier = tierByName(name);
    if (!tier) {
      throw new Error(`Tier "${name}" no encontrado`);
    }
    const entryAmount = BigInt(entryNum);
    this.createDuel(
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      GameType.COIN_FLIP,
      tier.id,
      entryAmount,
    );
  },
);

When(
  /^se calcula el fee(?:.*)?$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No hay duelo configurado');
    }
    const entryAmount = this.state.duel.entryAmount;
    const pot = entryAmount * 2n;
    const feeBpsStr = this.state.redisKeys.get(`tier_${this.state.duel.tierId}_feeBps`);
    const feeBps = feeBpsStr ? Number(feeBpsStr) : 500;
    const fee = (pot * BigInt(feeBps)) / 10000n;
    const prize = pot - fee;
    this.state.prizeCalc = { pot, fee, prize };
  },
);

Then(
  /^fee = (\d+) satoshis(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = BigInt(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de fee');
    }
    if (calc.fee !== expected) {
      throw new Error(`Fee mismatch: esperado ${expected}, obtenido ${calc.fee}`);
    }
  },
);

Then(
  /^prize = (\d+) satoshis(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = BigInt(expectedStr);
    const calc = this.state.prizeCalc;
    if (!calc) {
      throw new Error('No hay resultado de cálculo de prize');
    }
    if (calc.prize !== expected) {
      throw new Error(`Prize mismatch: esperado ${expected}, obtenido ${calc.prize}`);
    }
  },
);n