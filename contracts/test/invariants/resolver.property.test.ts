import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { network } from 'hardhat';
import * as fc from 'fast-check';
import { GameType } from '../helpers/constants.js';

/**
 * Property-based tests for `GameResolver.sol` invariants.
 *
 * Stack: node:test + fast-check + Hardhat Network. El resolver es 100% `pure`
 * (sin storage, sin side effects), así que **desplegamos UNA vez** y corremos
 * cientos/miles de invocaciones contra esa misma instancia. Esto sube la
 * cobertura ~200× vs el patrón fixture-per-run del vault sin coste extra.
 *
 * Invariantes ejecutables (ver `docs/RESOLVER-CONSTITUTION.md` §1):
 *   - INV-Domain        — `winner ∈ {1, 2}` ∀ input válido
 *   - INV-Symmetry      — distribución empírica P(P1 win) ≈ 0.5 (±tolerance)
 *   - INV-Tiebreaker    — en empate, bit 16 del seed decide
 *   - INV-DomainGuard   — `gameType ≥ 3` revierte con `InvalidGameType`
 *
 * Invariantes NO testeados (compiler-guaranteed, viven en §1 de la constitución):
 *   - INV-Determinism   — `pure` lo garantiza el compilador; testearlo es tautológico
 *   - INV-PureStateless — idem; no observable desde TS sin instrumentar gas/storage
 */

// numRuns alto: el resolver es pure — cada call solo es un eth_call (~5-15ms).
// Sample sizes grandes para que `INV-Symmetry` tenga poder estadístico real.
const NUM_RUNS_DOMAIN = 1000;
const NUM_RUNS_DOMAIN_GUARD = 200;
const SYMMETRY_SAMPLES = 4000;
// Bandas elegidas con margen Wald 99% (z≈2.576) sobre 4000 Bernoulli(0.5):
//   stderr = sqrt(0.5*0.5/4000) ≈ 0.00791
//   2.576 × stderr ≈ 0.0204
// Banda conservadora ±0.04 → P(false negative) << 1% bajo H0=0.5.
const SYMMETRY_TOLERANCE = 0.04;

describe('GameResolver — properties', () => {
  // Resolver desplegado UNA vez. Todas las properties leen del mismo contrato.
  let resolver: Awaited<ReturnType<typeof deployResolver>>;

  before(async () => {
    resolver = await deployResolver();
  });

  // ─── INV-Domain ────────────────────────────────────────────────────────

  describe('INV-Domain (property)', () => {
    it('winner ∈ {1, 2} ∀ (gameType ∈ {0,1,2}, seed)', async () => {
      const gameTypeArb = fc.constantFrom(
        GameType.CoinFlip,
        GameType.Dice,
        GameType.HigherLower,
      );
      const seedArb = fc.bigInt({ min: 0n, max: 2n ** 256n - 1n });

      await fc.assert(
        fc.asyncProperty(gameTypeArb, seedArb, async (gameType, seed) => {
          const winner = await resolver.read.resolve([gameType, seed]);
          return winner === 1 || winner === 2;
        }),
        { numRuns: NUM_RUNS_DOMAIN, endOnFailure: true },
      );
    });
  });

  // ─── INV-Symmetry ──────────────────────────────────────────────────────

  describe('INV-Symmetry (property)', () => {
    for (const [name, gameType] of [
      ['CoinFlip', GameType.CoinFlip],
      ['Dice', GameType.Dice],
      ['HigherLower', GameType.HigherLower],
    ] as const) {
      it(`${name}: P(P1 win) ∈ [0.5 ± ${SYMMETRY_TOLERANCE}] sobre ${SYMMETRY_SAMPLES} seeds aleatorios`, async () => {
        let p1Wins = 0;

        for (let i = 0; i < SYMMETRY_SAMPLES; i++) {
          // Seed pseudo-aleatorio uniforme en [0, 2^256). Usamos crypto-grade
          // randomness: cualquier sesgo en `Math.random()` distorsiona el test.
          const seed = randomUint256();
          const winner = await resolver.read.resolve([gameType, seed]);
          if (winner === 1) p1Wins++;
        }

        const p1Rate = p1Wins / SYMMETRY_SAMPLES;
        assert.ok(
          Math.abs(p1Rate - 0.5) < SYMMETRY_TOLERANCE,
          `${name}: P(P1 win)=${p1Rate.toFixed(4)} fuera de banda [${0.5 - SYMMETRY_TOLERANCE}, ${0.5 + SYMMETRY_TOLERANCE}] (P1 wins: ${p1Wins}/${SYMMETRY_SAMPLES}). ` +
            `Posibles causas: off-by-one en módulo, tiebreaker mal direccionado, bit allocation solapada.`,
        );
      });
    }
  });

  // ─── INV-Tiebreaker ────────────────────────────────────────────────────

  describe('INV-Tiebreaker (property)', () => {
    /**
     * Construye un seed donde `(seed % modulus) == ((seed >> 8) % modulus) == tieValue`,
     * forzando un empate determinista en el contrato. Bit 16 controla el desempate.
     *
     * Gotcha: bit 16 del seed original = bit 8 de `(seed >> 8)`, así que **contamina
     * la lectura de p2** cuando `tiebreaker=1`. La fórmula compensa eso.
     *
     * Modelo:
     *   `seed       = lowByte + 256·highByte + 65536·tb` (con `lowByte, highByte ∈ [0, modulus)`)
     *   `seed >> 8  = highByte + 256·tb`                (porque `lowByte < 256`)
     *
     *   p1 == tieValue ⇔ `(lowByte + k·highByte + k²·tb) ≡ tieValue` (mod `modulus`)
     *   p2 == tieValue ⇔ `(highByte + k·tb) ≡ tieValue` (mod `modulus`)
     *
     * con `k = 256 % modulus`, `k² = 65536 % modulus`.
     *
     * Despejamos primero `highByte` desde p2, luego `lowByte` desde p1.
     */
    const buildTieSeed = (modulus: number, tieValue: number, tiebreaker: 0 | 1): bigint => {
      const k = 256 % modulus;
      const k2 = 65536 % modulus;
      const mod = (n: number) => ((n % modulus) + modulus) % modulus;
      const highByte = mod(tieValue - k * tiebreaker);
      const lowByte = mod(tieValue - k * highByte - k2 * tiebreaker);
      return BigInt(lowByte) | (BigInt(highByte) << 8n) | (BigInt(tiebreaker) << 16n);
    };

    it('Dice tie: bit 16 controla winner (0→P1, 1→P2) ∀ tieValue ∈ [0,5]', async () => {
      const tieValueArb = fc.integer({ min: 0, max: 5 });

      await fc.assert(
        fc.asyncProperty(tieValueArb, async (tieValue) => {
          const seedP1Wins = buildTieSeed(6, tieValue, 0);
          const seedP2Wins = buildTieSeed(6, tieValue, 1);

          const [winnerBit0, winnerBit1] = await Promise.all([
            resolver.read.resolve([GameType.Dice, seedP1Wins]),
            resolver.read.resolve([GameType.Dice, seedP2Wins]),
          ]);

          return winnerBit0 === 1 && winnerBit1 === 2;
        }),
        { numRuns: 6, endOnFailure: true }, // 6 valores posibles, exhaustivo
      );
    });

    it('HigherLower tie: bit 16 controla winner (0→P1, 1→P2) ∀ tieValue ∈ [0,99]', async () => {
      const tieValueArb = fc.integer({ min: 0, max: 99 });

      await fc.assert(
        fc.asyncProperty(tieValueArb, async (tieValue) => {
          const seedP1Wins = buildTieSeed(100, tieValue, 0);
          const seedP2Wins = buildTieSeed(100, tieValue, 1);

          const [winnerBit0, winnerBit1] = await Promise.all([
            resolver.read.resolve([GameType.HigherLower, seedP1Wins]),
            resolver.read.resolve([GameType.HigherLower, seedP2Wins]),
          ]);

          return winnerBit0 === 1 && winnerBit1 === 2;
        }),
        { numRuns: 50, endOnFailure: true }, // muestreo amplio del rango [0, 99]
      );
    });
  });

  // ─── INV-DomainGuard ───────────────────────────────────────────────────

  describe('INV-DomainGuard (property)', () => {
    it('gameType ∈ [3, 255] revierte con InvalidGameType', async () => {
      const invalidGameTypeArb = fc.integer({ min: 3, max: 255 });
      const seedArb = fc.bigInt({ min: 0n, max: 2n ** 256n - 1n });

      await fc.assert(
        fc.asyncProperty(invalidGameTypeArb, seedArb, async (gameType, seed) => {
          try {
            await resolver.read.resolve([gameType, seed]);
            return false; // unreachable: debe haber revertido
          } catch (err) {
            return (err as Error).message.includes('InvalidGameType');
          }
        }),
        { numRuns: NUM_RUNS_DOMAIN_GUARD, endOnFailure: true },
      );
    });
  });
});

// ─── Helpers ─────────────────────────────────────────────────────────────

async function deployResolver() {
  const { viem } = await network.connect();
  return viem.deployContract('GameResolver');
}

/**
 * Genera un uint256 uniforme usando `crypto.getRandomValues`. Math.random()
 * NO es uniforme bit-a-bit y puede sesgar el test de simetría.
 */
function randomUint256(): bigint {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let acc = 0n;
  for (const byte of bytes) {
    acc = (acc << 8n) | BigInt(byte);
  }
  return acc;
}
