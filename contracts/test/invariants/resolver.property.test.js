import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import * as fc from 'fast-check';
import { network } from 'hardhat';
import { GameType } from '../helpers/constants.js';
/**
 * Property-based tests for `GameResolver.sol` invariants.
 *
 * Stack: node:test + fast-check + Hardhat Network. El resolver es 100% `pure`
 * (sin storage, sin side effects), así que **desplegamos UNA vez** y corremos
 * cientos/miles de invocaciones contra esa misma instancia. Esto sube la
 * cobertura ~200× vs el patrón fixture-per-run del vault sin coste extra.
 *
 * Invariantes ejecutables (ver `docs/constitutions/RESOLVER-CONSTITUTION.md` §1):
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
//
// Detection floor: ~4pp de asimetría. Bugs sub-4pp (sesgos sutiles, no
// estructurales) requieren más samples — por ej. 40 000 → ±0.013, 400 000
// → ±0.0041. Trade-off elegido: 4000 atrapa los bugs catastróficos (módulo
// invertido, comparación al revés, tiebreaker mal direccionado) en <1s/gameType.
const SYMMETRY_TOLERANCE = 0.04;
// Arbitrary uint256 — reusable across properties que necesitan seeds aleatorios.
const MAX_UINT256 = 2n ** 256n - 1n;
const seedArb = fc.bigInt({ min: 0n, max: MAX_UINT256 });
describe('GameResolver — properties', () => {
    // Resolver desplegado UNA vez. Todas las properties leen del mismo contrato.
    let resolver;
    before(async () => {
        resolver = await deployResolver();
    });
    // ─── INV-Domain ────────────────────────────────────────────────────────
    describe('INV-Domain (property)', () => {
        it('winner ∈ {1, 2} ∀ (gameType ∈ {0,1,2}, seed)', async () => {
            const gameTypeArb = fc.constantFrom(GameType.CoinFlip, GameType.Dice, GameType.HigherLower);
            await fc.assert(fc.asyncProperty(gameTypeArb, seedArb, async (gameType, seed) => {
                const winner = await resolver.read.resolve([gameType, seed]);
                return winner === 1 || winner === 2;
            }), { numRuns: NUM_RUNS_DOMAIN, endOnFailure: true });
        });
    });
    // ─── INV-Symmetry ──────────────────────────────────────────────────────
    describe('INV-Symmetry (property)', () => {
        for (const [name, gameType] of [
            ['CoinFlip', GameType.CoinFlip],
            ['Dice', GameType.Dice],
            ['HigherLower', GameType.HigherLower],
        ]) {
            it(`${name}: P(P1 win) ∈ [0.5 ± ${SYMMETRY_TOLERANCE}] sobre ${SYMMETRY_SAMPLES} seeds aleatorios`, async () => {
                let p1Wins = 0;
                for (let i = 0; i < SYMMETRY_SAMPLES; i++) {
                    // Seed pseudo-aleatorio uniforme en [0, 2^256). Usamos crypto-grade
                    // randomness: cualquier sesgo en `Math.random()` distorsiona el test.
                    const seed = randomUint256();
                    const winner = await resolver.read.resolve([gameType, seed]);
                    if (winner === 1)
                        p1Wins++;
                }
                const p1Rate = p1Wins / SYMMETRY_SAMPLES;
                assert.ok(Math.abs(p1Rate - 0.5) < SYMMETRY_TOLERANCE, `${name}: P(P1 win)=${p1Rate.toFixed(4)} fuera de banda [${0.5 - SYMMETRY_TOLERANCE}, ${0.5 + SYMMETRY_TOLERANCE}] (P1 wins: ${p1Wins}/${SYMMETRY_SAMPLES}). ` +
                    `Posibles causas: off-by-one en módulo, tiebreaker mal direccionado, bit allocation solapada.`);
            });
        }
    });
    // ─── INV-Tiebreaker ────────────────────────────────────────────────────
    describe('INV-Tiebreaker (exhaustive)', () => {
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
        function buildTieSeed(modulus, tieValue, highBits) {
            // `highBits` replaces the previous `tiebreaker: 0 | 1` parameter. The
            // contract's tiebreaker reads `(seed >> 16) % 2` — i.e. bit 16 only —
            // but the upper bits of `seed >> 16` are reachable from a real VRF
            // seed, so a faulty mutation like `% 2` → `* 2` (survivor #91 of the
            // pre-mainnet campaign 2026-05-12) goes undetected if all test seeds
            // have `seed >> 16 ∈ {0, 1}`. The parameter is now arbitrary so the
            // suite can probe `seed >> 16 ∈ {2, 3, 4, 5, ...}` and force the
            // mutant to diverge from the original.
            const k = 256 % modulus;
            const k2 = 65536 % modulus;
            const mod = (n) => ((n % modulus) + modulus) % modulus;
            const highByte = mod(tieValue - k * highBits);
            const lowByte = mod(tieValue - k * highByte - k2 * highBits);
            return BigInt(lowByte) | (BigInt(highByte) << 8n) | (BigInt(highBits) << 16n);
        }
        /**
         * Sanity-check independiente: re-implementa la lectura del contrato en JS y
         * verifica que el seed construido produce p1 == p2 == expectedTieValue. Si la
         * fórmula `buildTieSeed` o el bit allocation del contrato divergen, este aserto
         * falla **antes** del test on-chain con un mensaje accionable. Sin él, una
         * fórmula rota podría producir un no-tie donde p1 gana naturalmente y el leg
         * `tiebreaker=0` pasaría falsamente.
         */
        function assertSeedForcesTie(seed, modulus, expectedTieValue, label) {
            const p1Roll = Number(seed % BigInt(modulus));
            const p2Roll = Number((seed >> 8n) % BigInt(modulus));
            assert.equal(p1Roll, expectedTieValue, `${label}: p1Roll=${p1Roll} ≠ expected ${expectedTieValue} — buildTieSeed broken`);
            assert.equal(p2Roll, expectedTieValue, `${label}: p2Roll=${p2Roll} ≠ expected ${expectedTieValue} — buildTieSeed broken`);
        }
        /**
         * Caso de uso: para cada tieValue en el rango exhaustivo del modulus, construye
         * los dos seeds (tb=0 y tb=1), verifica precondition (forzaron tie) y dispara
         * resolve. Loop literal en lugar de `fc.integer` — fast-check no garantiza
         * unicidad en `numRuns`, así que la cobertura aquí es 100% determinista.
         */
        async function runExhaustiveTiebreakerTest(gameType, modulus) {
            for (let tieValue = 0; tieValue < modulus; tieValue++) {
                const seedP1Wins = buildTieSeed(modulus, tieValue, 0);
                const seedP2Wins = buildTieSeed(modulus, tieValue, 1);
                assertSeedForcesTie(seedP1Wins, modulus, tieValue, `tieValue=${tieValue}, tb=0`);
                assertSeedForcesTie(seedP2Wins, modulus, tieValue, `tieValue=${tieValue}, tb=1`);
                const [winnerBit0, winnerBit1] = await Promise.all([
                    resolver.read.resolve([gameType, seedP1Wins]),
                    resolver.read.resolve([gameType, seedP2Wins]),
                ]);
                assert.equal(winnerBit0, 1, `tieValue=${tieValue}, tb=0: expected winner=1 (P1), got ${winnerBit0}`);
                assert.equal(winnerBit1, 2, `tieValue=${tieValue}, tb=1: expected winner=2 (P2), got ${winnerBit1}`);
            }
        }
        it('Dice tie: bit 16 controla winner (0→P1, 1→P2) ∀ tieValue ∈ [0,5]', async () => {
            await runExhaustiveTiebreakerTest(GameType.Dice, 6);
        });
        it('HigherLower tie: bit 16 controla winner (0→P1, 1→P2) ∀ tieValue ∈ [0,99]', async () => {
            await runExhaustiveTiebreakerTest(GameType.HigherLower, 100);
        });
        // INV-Tiebreaker — high bits robustness. The exhaustive test above uses
        // `seed >> 16 ∈ {0, 1}` for the tiebreaker, which leaves a hole: a mutation
        // that replaces `% 2` with `* 2` (survivor #91 of pre-mainnet campaign
        // 2026-05-12) coincidentally produces the same {0, ≠0} discrimination on
        // those small values. Real VRF seeds have `seed >> 16` ∈ [0, 2^240), so
        // the tiebreaker MUST depend on bit 16 only — bits 17+ must NOT affect
        // the outcome. These cases force divergence:
        //   - highBits=2 (binary 10): bit 16=0, original returns P1, mutant '* 2' returns 4≠0 → P2 (diverges)
        //   - highBits=4 (binary 100): bit 16=0, original P1, mutant 8≠0 → P2 (diverges)
        //   - highBits=3 (binary 11): bit 16=1, original P2, mutant 6≠0 → P2 (matches by coincidence)
        //   - highBits=5 (binary 101): bit 16=1, original P2, mutant 10≠0 → P2 (matches by coincidence)
        // Original: `(seed >> 16) % 2 == 0` depends ONLY on bit 16.
        it('Dice tie: bits 17+ do NOT affect tiebreaker (kills mutant #91)', async () => {
            const cases = [
                { highBits: 2, expectedWinner: 1 },
                { highBits: 4, expectedWinner: 1 },
                { highBits: 3, expectedWinner: 2 },
                { highBits: 5, expectedWinner: 2 },
            ];
            for (const { highBits, expectedWinner } of cases) {
                const seed = buildTieSeed(6, 0, highBits);
                assertSeedForcesTie(seed, 6, 0, `Dice highBits=${highBits}`);
                const winner = await resolver.read.resolve([GameType.Dice, seed]);
                assert.equal(winner, expectedWinner, `Dice tie highBits=${highBits}: bit 16=${highBits & 1}, expected winner=${expectedWinner}, got ${winner}`);
            }
        });
        it('HigherLower tie: bits 17+ do NOT affect tiebreaker (kills mutant #91)', async () => {
            const cases = [
                { highBits: 2, expectedWinner: 1 },
                { highBits: 4, expectedWinner: 1 },
                { highBits: 3, expectedWinner: 2 },
                { highBits: 5, expectedWinner: 2 },
            ];
            for (const { highBits, expectedWinner } of cases) {
                const seed = buildTieSeed(100, 0, highBits);
                assertSeedForcesTie(seed, 100, 0, `HigherLower highBits=${highBits}`);
                const winner = await resolver.read.resolve([GameType.HigherLower, seed]);
                assert.equal(winner, expectedWinner, `HigherLower tie highBits=${highBits}: bit 16=${highBits & 1}, expected winner=${expectedWinner}, got ${winner}`);
            }
        });
    });
    // ─── INV-DomainGuard ───────────────────────────────────────────────────
    describe('INV-DomainGuard (property)', () => {
        it('gameType ∈ [3, 255] revierte con InvalidGameType', async () => {
            const invalidGameTypeArb = fc.integer({ min: 3, max: 255 });
            await fc.assert(fc.asyncProperty(invalidGameTypeArb, seedArb, async (gameType, seed) => {
                try {
                    await resolver.read.resolve([gameType, seed]);
                    return false; // unreachable: debe haber revertido
                }
                catch (err) {
                    return matchesCustomError(err, 'InvalidGameType');
                }
            }), { numRuns: NUM_RUNS_DOMAIN_GUARD, endOnFailure: true });
        });
    });
});
// ─── Helpers ─────────────────────────────────────────────────────────────
async function deployResolver() {
    const { viem } = await network.create();
    return viem.deployContract('GameResolver');
}
/**
 * Genera un uint256 uniforme usando `crypto.getRandomValues`. Math.random()
 * NO es uniforme bit-a-bit y puede sesgar el test de simetría.
 */
function randomUint256() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    let acc = 0n;
    for (const byte of bytes) {
        acc = (acc << 8n) | BigInt(byte);
    }
    return acc;
}
/**
 * Verifica que un error revertido corresponde al custom error `errorName` exacto.
 *
 * Estrategia dual:
 *   1. **Estructurada** — viem decodifica custom errors a `err.cause.data.errorName`
 *      cuando el ABI está disponible. Match exacto, robusto a renames de mensajes.
 *   2. **Fallback regex con word boundary** — si la decodificación estructurada
 *      no está disponible (RPC raw, ABI reload), regex `\bErrorName\b` evita
 *      falsos positivos contra futuros errores con prefijo similar (ej. añadir
 *      `InvalidGameTypeForTier` no debe colar como `InvalidGameType`).
 *
 * Sin esto, `message.includes('InvalidGameType')` pasaría con cualquier custom
 * error que contenga el substring — silent failure si el contrato evoluciona.
 */
function matchesCustomError(err, errorName) {
    const decoded = err.cause?.data?.errorName;
    if (decoded !== undefined)
        return decoded === errorName;
    const message = err.message;
    return new RegExp(`\\b${errorName}\\b`).test(message);
}
//# sourceMappingURL=resolver.property.test.js.map