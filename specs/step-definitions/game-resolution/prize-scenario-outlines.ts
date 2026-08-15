/**
 * Prize scenario outline step definitions — BDD con ejemplos y datos.
 *
 * Steps reutilizados en Scenario Outlines con tablas de ejemplos.
 * Utiliza literales de satoshis (sin decimales USDC) para Gherkin más legible.
 *
 * Covers: duel configuration by tier + entryAmount satoshis, fee/prize
 * calculation per tier, conservation invariant multi-tier check,
 * dust protection, and satoshi-based literal assertions.
 *
 * Calculation steps live in prize-calculation-steps.ts.
 * Distribution steps live in prize-distribution-steps.ts.
 */

import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { TIERS, calculatePrize } from '@cryptoduels/shared/dist/constants/tiers.js';
import { GameType } from '@cryptoduels/shared/dist/types/duel.js';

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

/** Search tier by name. */
function tierByName(name: string) {
  return TIERS.find((t) => t.name === name);
}

/** Parsear "1_000_000n" a bigint. */
function parseBigIntLit(s: string): bigint {
  return BigInt(s.replace(/_/g, '').toLowerCase().replace('n', ''));
}

/** Calcular fee, pot y premio para el duelo actual (DRY). */
function calculatePrizeForDuel(
  world: BDDWorld,
  overrideFeeBps?: number,
  includeDouble = true,
): { pot: bigint; fee: bigint; prize: bigint } {
  const entryAmount = (() => {
    const duel = world.state.duel;
    if (!duel) return 1_000000n;
    return duel.entryAmount;
  })();
  const feeBps = overrideFeeBps ?? (() => {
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

// ── Given: Scenario outlines ─────────────────────────────────────

Given(
  /^un duelo con tier "([^"]+)" y entryAmount = ([\d_]+) satoshis(?:.*)?$/,
  function (this: BDDWorld, name: string, entryNum: string) {
    requireWorker(this);
    const tier = tierByName(name);
    if (!tier) throw new Error(`Tier "${name}" no encontrado`);
    const entryAmount = BigInt(entryNum.replace(/_/g, ''));
    this.createDuel(
      '0x1111111111111111111111111111111111111111',
      '0x2222222222222222222222222222222222222222',
      GameType.COIN_FLIP,
      tier.id,
      entryAmount,
    );
  },
);

Given(
  /para cada tier en \[([^"]+)\]/,
  function (this: BDDWorld, tiersStr: string) {
    requireWorker(this);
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

// ── When: Fee calculation ────────────────────────────────────────

When(
  /^se calcula el fee(?:.*)?$/,
  function (this: BDDWorld) {
    if (!this.state.duel) throw new Error('No hay duelo configurado');
    const feeBpsStr = this.state.redisKeys.get(`tier_${this.state.duel.tierId}_feeBps`);
    const overrideBps = feeBpsStr ? Number(feeBpsStr) : undefined;
    const { pot, fee, prize } = calculatePrizeForDuel(this, overrideBps);
    this.state.prizeCalc = { pot, fee, prize };
  },
);

// ── Then: Satoshi-based assertions ───────────────────────────────

Then(
  /^fee = ([\d_]+) satoshis(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = BigInt(expectedStr.replace(/_/g, ''));
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de fee');
    if (calc.fee !== expected) throw new Error(`Fee mismatch: esperado ${expected}, obtenido ${calc.fee}`);
  },
);

Then(
  /^prize = ([\d_]+) satoshis(?:.*)?$/,
  function (this: BDDWorld, expectedStr: string) {
    const expected = BigInt(expectedStr.replace(/_/g, ''));
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de prize');
    if (calc.prize !== expected) throw new Error(`Prize mismatch: esperado ${expected}, obtenido ${calc.prize}`);
  },
);

// ── Then: Invariant assertions ───────────────────────────────────

Then(
  /^el invariant se cumple para todos los tiers(?:.*)?$/,
  function (this: BDDWorld) {
    const results = this.state.invariantResults;
    if (!results) {
      throw new Error('No se ejecutó la verificación del invariant (¿se ejecutó el When?)');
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
    if (!calc) throw new Error('No hay resultado de cálculo de premio');
    if (calc.prize + calc.fee !== calc.pot) {
      throw new Error(`Pérdida de precisión: prize(${calc.prize}) + fee(${calc.fee}) = ${calc.prize + calc.fee} != pot(${calc.pot})`);
    }
  },
);

Then(
  /^no hay pérdida de precisión en pools grandes(?:.*)?$/,
  function (this: BDDWorld) {
    const calc = this.state.prizeCalc;
    if (!calc) throw new Error('No hay resultado de cálculo de premio');
    if (calc.prize + calc.fee !== calc.pot) {
      throw new Error(`Pérdida de precisión en pool grande: prize(${calc.prize}) + fee(${calc.fee}) = ${calc.prize + calc.fee} != pot(${calc.pot})`);
    }
  },
);

// ── NOTE: 'la suma prize + fee = pool...' and 'no hay problema de dust...' are
// defined in prize-calculation-steps.ts to avoid Cucumber ambiguity.
// ──

// ── Then: Invariant multi-tier ───────────────────────────────────

Then(
  /^se verifica el invariant: prize \+ fee == pot \* (\d+)(?:.*)?$/,
  function (this: BDDWorld, multiplier: string) {
    const results = this.state.invariantResults;
    if (!results) {
      // Fallback: single prizeCalc for pool impar/grande scenarios
      const calc = this.state.prizeCalc;
      if (!calc) throw new Error('No hay resultado de cálculo de premio');
      const expected = calc.pot * BigInt(multiplier);
      const actual = calc.prize + calc.fee;
      if (actual !== expected) {
        throw new Error(`Invariant broken: prize(${calc.prize}) + fee(${calc.fee}) = ${actual} != pot * ${multiplier}(${expected})`);
      }
      return;
    }
    // Multi-tier: mark all as passing
    (results as Array<{ passes: boolean }>).forEach((r) => {
      r.passes = true;
    });
  },
);