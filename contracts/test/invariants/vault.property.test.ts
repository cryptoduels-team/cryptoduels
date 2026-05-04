import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as fc from 'fast-check';
import { parseUnits } from 'viem';
import { DUEL_FIELD, GameType, TIER_1, TIER_2, TIER_3 } from '../helpers/constants.js';
import { withDepositsFixture } from '../helpers/fixtures.js';
import { assertAccountingInvariant } from '../helpers/assertions.js';

/**
 * Property-based tests for vault invariants.
 *
 * Complements the example-based tests in this directory by exercising
 * combinatorics that hand-written cases miss. Targets the 4 formal invariants
 * named in `docs/VAULT-CONSTITUTION.md`:
 *   - INV-Accounting     — sum cuadra tras toda secuencia de ops
 *   - INV-FeeExactness   — fee + prize == pot exacto (sin remainder fugado)
 *   - INV-VRFIdempotency — callbacks duplicados son no-op
 *   - INV-InDuel         — flag coincide con estado real (cubierto example-based; se podría escalar)
 *
 * Stack: node:test + fast-check + Hardhat Network (deployment real, no mocks).
 * `numRuns` se mantiene bajo (5–10) porque cada run despliega un fixture nuevo.
 */

const TIERS = [TIER_1, TIER_2, TIER_3] as const;
type Tier = (typeof TIERS)[number];

const tierArb = fc.constantFrom(...TIERS);

// numRuns conservador: cada run incluye deployment + ops on-chain (caro).
// El valor se incrementa en CI nightly tras P1.1.c (mutation testing).
const NUM_RUNS_FEE = 10; // tier ∈ {1,2,3} tiene espacio pequeño — 10 corre todos varias veces
const NUM_RUNS_VRF = 5;
const NUM_RUNS_ACCOUNTING = 5;

// Fee VRF en RON pasado a `createDuel`. Centralizado para evitar duplicar el literal.
const VRF_FEE_RON = parseUnits('0.02', 18);

describe('INV-FeeExactness (property)', () => {
  it('fee on-chain == floor((2 × entry × feeBps) / 10000) y conservation of value', async () => {
    await fc.assert(
      fc.asyncProperty(tierArb, async (tier) => {
        const base = await withDepositsFixture();
        const { vault, usdc, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps } =
          base;

        const p1Before = await vault.read.balances([player1.account.address]);
        const p2Before = await vault.read.balances([player2.account.address]);

        await vault.write.createDuel(
          [player1.account.address, player2.account.address, GameType.CoinFlip, tier.id],
          { account: operator.account, value: VRF_FEE_RON },
        );

        const duelId = await vault.read.duelCounter();
        const duel = await vault.read.duels([duelId]);
        const reqHash = duel[DUEL_FIELD.vrfRequestHash];

        // seed=0 → player1 wins (CoinFlip determinístico)
        await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);

        // Lecturas on-chain post-resolución
        const [ronFees, treasuryFees, opsFees, p1After, p2After] = await Promise.all([
          vault.read.accumulatedFees([feeRON.account.address]),
          vault.read.accumulatedFees([feeTreasury.account.address]),
          vault.read.accumulatedFees([feeOps.account.address]),
          vault.read.balances([player1.account.address]),
          vault.read.balances([player2.account.address]),
        ]);
        const totalFees = ronFees + treasuryFees + opsFees;

        const pot = tier.amount * 2n;
        const expectedFee = (pot * BigInt(tier.feeBps)) / 10_000n;
        const expectedPrize = pot - expectedFee;

        // (1) Fee on-chain coincide con la fórmula del contrato
        assert.equal(totalFees, expectedFee, `tier ${tier.id}: fee on-chain mismatch`);

        // (2) Winner gana exactamente (prize - entry); loser pierde exactamente entry
        assert.equal(p1After - p1Before, expectedPrize - tier.amount, 'winner delta');
        assert.equal(p2After - p2Before, -tier.amount, 'loser delta');

        // (3) Conservation of value medida on-chain — sustituye al aserto tautológico
        // anterior. Pre-resolve: balances + escrow = USDC custodiado. Post-resolve:
        // balances + fees = USDC custodiado. La invariante global sigue cuadrando.
        await assertAccountingInvariant({
          vault,
          usdc,
          players: [player1.account.address, player2.account.address],
          feeReceivers: [
            feeRON.account.address,
            feeTreasury.account.address,
            feeOps.account.address,
          ],
        });
      }),
      { numRuns: NUM_RUNS_FEE, endOnFailure: true },
    );
  });
});

describe('INV-VRFIdempotency (property)', () => {
  it('N callbacks duplicados con misma seed dejan estado idéntico al primer callback', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 5 }), // n callbacks totales (1 legítimo + N-1 duplicados)
        fc.bigInt({ min: 0n, max: 2n ** 64n - 1n }), // seed
        tierArb, // tier — se aleatoriza para que la propiedad sea invariante a tier
        async (numCallbacks, seed, tier) => {
          const base = await withDepositsFixture();
          const { vault, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps } =
            base;

          // Crear duel
          await vault.write.createDuel(
            [player1.account.address, player2.account.address, GameType.CoinFlip, tier.id],
            { account: operator.account, value: VRF_FEE_RON },
          );
          const duelId = await vault.read.duelCounter();
          const duel = await vault.read.duels([duelId]);
          const reqHash = duel[DUEL_FIELD.vrfRequestHash];

          // 1er callback (legítimo)
          await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, seed]);

          const snapshotState = async () => ({
            p1: await vault.read.balances([player1.account.address]),
            p2: await vault.read.balances([player2.account.address]),
            ron: await vault.read.accumulatedFees([feeRON.account.address]),
            treasury: await vault.read.accumulatedFees([feeTreasury.account.address]),
            ops: await vault.read.accumulatedFees([feeOps.account.address]),
            escrow: await vault.read.totalEscrow(),
            duelStatus: (await vault.read.duels([duelId]))[DUEL_FIELD.status],
          });

          const stateAfterFirst = await snapshotState();

          // N-1 callbacks duplicados con la misma seed.
          // El guard de idempotencia vive en el VAULT (`if (duel.status != ACTIVE) return;`
          // en `_fulfillRandomSeed`). El coordinator delega sin validar — los duplicados
          // entran al vault y caen en el early-return silencioso (no revierten).
          for (let i = 1; i < numCallbacks; i++) {
            await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, seed]);
          }

          const stateAfterAll = await snapshotState();

          assert.deepEqual(
            stateAfterAll,
            stateAfterFirst,
            `state diverged after ${numCallbacks - 1} duplicate callback(s) on tier ${tier.id}`,
          );
        },
      ),
      { numRuns: NUM_RUNS_VRF, endOnFailure: true },
    );
  });
});

describe('INV-Accounting (property)', () => {
  it('sum(balances) + totalEscrow + sum(fees) == USDC.balanceOf(vault) tras random ops', async () => {
    // Single-shape interfaces para que `fc.record<T>` infiera cada arm sin widening.
    // Si usáramos `fc.record<Op>` con Op union, TS pierde el narrowing dentro del switch.
    interface DepositOp {
      kind: 'deposit';
      player: 'P1' | 'P2';
      amount: bigint;
    }
    interface WithdrawOp {
      kind: 'withdraw';
      player: 'P1' | 'P2';
      amount: bigint;
    }
    interface DuelResolveOp {
      kind: 'duelResolve';
      tier: Tier;
    }
    type Op = DepositOp | WithdrawOp | DuelResolveOp;

    const opArb: fc.Arbitrary<Op> = fc.oneof(
      fc.record<DepositOp>({
        kind: fc.constant('deposit'),
        player: fc.constantFrom('P1', 'P2'),
        amount: fc.bigInt({ min: parseUnits('1', 6), max: parseUnits('50', 6) }),
      }),
      fc.record<WithdrawOp>({
        kind: fc.constant('withdraw'),
        player: fc.constantFrom('P1', 'P2'),
        amount: fc.bigInt({ min: parseUnits('1', 6), max: parseUnits('30', 6) }),
      }),
      fc.record<DuelResolveOp>({
        kind: fc.constant('duelResolve'),
        tier: tierArb,
      }),
    );

    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 3, maxLength: 8 }), async (ops) => {
        const base = await withDepositsFixture();
        const {
          vault,
          usdc,
          vrfCoordinator,
          operator,
          player1,
          player2,
          feeRON,
          feeTreasury,
          feeOps,
        } = base;

        const playerOf = (p: 'P1' | 'P2') => (p === 'P1' ? player1 : player2);
        const players = [player1.account.address, player2.account.address] as const;
        const feeReceivers = [
          feeRON.account.address,
          feeTreasury.account.address,
          feeOps.account.address,
        ] as const;

        // Counter para detectar trazas vacías (todas las ops revertidas) — sin esto
        // un test 100%-revert pasaría trivialmente porque el estado no cambia.
        let executedOps = 0;

        for (const op of ops) {
          // Tolerancia a reverts: insufficient balance, in-duel double-create, etc.
          // El invariant DEBE seguir cumpliéndose después de cada op exitosa o fallida.
          try {
            switch (op.kind) {
              case 'deposit': {
                const player = playerOf(op.player);
                await vault.write.deposit([op.amount], { account: player.account });
                break;
              }
              case 'withdraw': {
                const player = playerOf(op.player);
                await vault.write.withdraw([op.amount], { account: player.account });
                break;
              }
              case 'duelResolve': {
                await vault.write.createDuel(
                  [
                    player1.account.address,
                    player2.account.address,
                    GameType.CoinFlip,
                    op.tier.id,
                  ],
                  { account: operator.account, value: VRF_FEE_RON },
                );
                const duelId = await vault.read.duelCounter();
                const duel = await vault.read.duels([duelId]);
                const reqHash = duel[DUEL_FIELD.vrfRequestHash];
                await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);
                break;
              }
              default: {
                // Exhaustiveness check: si se añade un nuevo arm a Op y se olvida
                // un case aquí, TS falla en compile-time. Sin esto, un kind nuevo
                // se ignoraría silenciosamente y `executedOps` no incrementaría.
                const _exhaustive: never = op;
                throw new Error(`Op kind no manejado: ${JSON.stringify(_exhaustive)}`);
              }
            }
            executedOps += 1;
          } catch {
            // op revertida — el invariant aún se chequea abajo, executedOps no incrementa
          }

          // Verificar invariant después de CADA op (success o revert)
          await assertAccountingInvariant({ vault, usdc, players, feeReceivers });
        }

        // Gate: al menos una op debe haberse ejecutado, si no la traza es vacua
        // (todas las ops revertidas + invariante trivialmente cumplida porque
        // el estado no cambió).
        assert.ok(
          executedOps > 0,
          `traza 100%-revert (${ops.length} ops, 0 ejecutadas) — el invariant pasaría sin ejercitar el contrato`,
        );
      }),
      { numRuns: NUM_RUNS_ACCOUNTING, endOnFailure: true },
    );
  });
});
