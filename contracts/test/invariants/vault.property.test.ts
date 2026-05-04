import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as fc from 'fast-check';
import { parseUnits } from 'viem';
import { GameType, TIER_1, TIER_2, TIER_3 } from '../helpers/constants.js';
import { withDepositsFixture } from '../helpers/fixtures.js';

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
const tierArb = fc.constantFrom(...TIERS);

// numRuns conservador: cada run incluye deployment + ops on-chain (caro).
// El valor se incrementa en CI nightly tras P1.1.c (mutation testing).
const NUM_RUNS_FEE = 10; // tier ∈ {1,2,3} tiene espacio pequeño — 10 corre todos varias veces
const NUM_RUNS_VRF = 5;
const NUM_RUNS_ACCOUNTING = 5;

describe('INV-FeeExactness (property)', () => {
  it('fee + prize == pot exacto para todo tier ∈ {1,2,3}, sin remainder fugado', async () => {
    await fc.assert(
      fc.asyncProperty(tierArb, async (tier) => {
        const base = await withDepositsFixture();
        const { vault, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps } =
          base;

        const p1Before = await vault.read.balances([player1.account.address]);
        const p2Before = await vault.read.balances([player2.account.address]);

        await vault.write.createDuel(
          [player1.account.address, player2.account.address, GameType.CoinFlip, tier.id],
          { account: operator.account, value: parseUnits('0.02', 18) },
        );

        const duelId = await vault.read.duelCounter();
        const duel = await vault.read.duels([duelId]);
        const reqHash = duel[7];

        // seed=0 -> player1 wins (CoinFlip determinístico)
        await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);

        const pot = tier.amount * 2n;
        const expectedFee = (pot * BigInt(tier.feeBps)) / 10_000n;
        const expectedPrize = pot - expectedFee;

        const ronFees = await vault.read.accumulatedFees([feeRON.account.address]);
        const treasuryFees = await vault.read.accumulatedFees([feeTreasury.account.address]);
        const opsFees = await vault.read.accumulatedFees([feeOps.account.address]);
        const totalFees = ronFees + treasuryFees + opsFees;

        const p1After = await vault.read.balances([player1.account.address]);
        const p2After = await vault.read.balances([player2.account.address]);

        // Property 1: fee on-chain == fórmula determinística
        assert.equal(totalFees, expectedFee, `tier ${tier.id}: fee mismatch`);
        // Property 2: fee + prize == pot exacto (no remainder fugado)
        assert.equal(totalFees + expectedPrize, pot, `tier ${tier.id}: fee+prize !== pot`);
        // Property 3: winner gana (prize - entry); loser pierde entry
        assert.equal(p1After - p1Before, expectedPrize - tier.amount, 'winner delta');
        assert.equal(p2After - p2Before, -tier.amount, 'loser delta');
      }),
      { numRuns: NUM_RUNS_FEE, endOnFailure: true },
    );
  });
});

describe('INV-VRFIdempotency (property)', () => {
  it('N callbacks duplicados con misma seed dejan estado idéntico al primer callback', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 5 }), // n duplicados (2..5 callbacks totales)
        fc.bigInt({ min: 0n, max: 2n ** 64n - 1n }), // seed
        async (numCallbacks, seed) => {
          const base = await withDepositsFixture();
          const { vault, vrfCoordinator, operator, player1, player2, feeRON, feeTreasury, feeOps } =
            base;

          // Crear duel
          await vault.write.createDuel(
            [player1.account.address, player2.account.address, GameType.CoinFlip, TIER_1.id],
            { account: operator.account, value: parseUnits('0.02', 18) },
          );
          const duelId = await vault.read.duelCounter();
          const duel = await vault.read.duels([duelId]);
          const reqHash = duel[7];

          // 1er callback (legítimo)
          await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, seed]);

          // Snapshot del estado tras 1er callback
          const stateAfterFirst = {
            p1: await vault.read.balances([player1.account.address]),
            p2: await vault.read.balances([player2.account.address]),
            ron: await vault.read.accumulatedFees([feeRON.account.address]),
            treasury: await vault.read.accumulatedFees([feeTreasury.account.address]),
            ops: await vault.read.accumulatedFees([feeOps.account.address]),
            escrow: await vault.read.totalEscrow(),
            duelStatus: (await vault.read.duels([duelId]))[6], // [6] = status
          };

          // N-1 callbacks duplicados con la MISMA seed
          // El contrato debe ignorarlos (status != ACTIVE)
          for (let i = 1; i < numCallbacks; i++) {
            // El MockVRFCoordinator entrega aunque el duel esté resuelto.
            // El contrato (CryptoDuelsVault) es quien debe hacer el guard.
            try {
              await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, seed]);
            } catch {
              // Si revierte, también es aceptable — significa el guard está en el coordinator.
              // El invariante real es: estado pre == estado post.
            }
          }

          // Snapshot del estado tras todos los duplicados
          const stateAfterAll = {
            p1: await vault.read.balances([player1.account.address]),
            p2: await vault.read.balances([player2.account.address]),
            ron: await vault.read.accumulatedFees([feeRON.account.address]),
            treasury: await vault.read.accumulatedFees([feeTreasury.account.address]),
            ops: await vault.read.accumulatedFees([feeOps.account.address]),
            escrow: await vault.read.totalEscrow(),
            duelStatus: (await vault.read.duels([duelId]))[6],
          };

          assert.deepEqual(
            stateAfterAll,
            stateAfterFirst,
            `state diverged after ${numCallbacks - 1} duplicate callback(s)`,
          );
        },
      ),
      { numRuns: NUM_RUNS_VRF, endOnFailure: true },
    );
  });
});

describe('INV-Accounting (property)', () => {
  it('sum(balances) + totalEscrow + sum(fees) == USDC.balanceOf(vault) tras random ops', async () => {
    type Op =
      | { kind: 'deposit'; player: 'P1' | 'P2'; amount: bigint }
      | { kind: 'withdraw'; player: 'P1' | 'P2'; amount: bigint }
      | { kind: 'duelResolve'; tier: typeof TIER_1 | typeof TIER_2 | typeof TIER_3 };

    const opArb = fc.oneof(
      fc.record<Op>({
        kind: fc.constant('deposit'),
        player: fc.constantFrom('P1', 'P2'),
        amount: fc.bigInt({ min: parseUnits('1', 6), max: parseUnits('50', 6) }),
      }),
      fc.record<Op>({
        kind: fc.constant('withdraw'),
        player: fc.constantFrom('P1', 'P2'),
        amount: fc.bigInt({ min: parseUnits('1', 6), max: parseUnits('30', 6) }),
      }),
      fc.record<Op>({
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

        for (const op of ops) {
          // Tolerancia a reverts: insufficient balance, etc. — saltamos y seguimos.
          // El invariant DEBE seguir cumpliéndose después de cada op exitosa o fallida.
          try {
            if (op.kind === 'deposit') {
              const player = playerOf(op.player);
              await vault.write.deposit([op.amount], { account: player.account });
            } else if (op.kind === 'withdraw') {
              const player = playerOf(op.player);
              await vault.write.withdraw([op.amount], { account: player.account });
            } else if (op.kind === 'duelResolve') {
              await vault.write.createDuel(
                [
                  player1.account.address,
                  player2.account.address,
                  GameType.CoinFlip,
                  op.tier.id,
                ],
                { account: operator.account, value: parseUnits('0.02', 18) },
              );
              const duelId = await vault.read.duelCounter();
              const duel = await vault.read.duels([duelId]);
              const reqHash = duel[7];
              await vrfCoordinator.write.fulfillRandomSeed([vault.address, reqHash, 0n]);
            }
          } catch {
            // op revertida — el invariant aún se chequea abajo
          }

          // Verificar invariant después de CADA op
          const sumBalances =
            (await vault.read.balances([player1.account.address])) +
            (await vault.read.balances([player2.account.address]));
          const escrow = await vault.read.totalEscrow();
          const sumFees =
            (await vault.read.accumulatedFees([feeRON.account.address])) +
            (await vault.read.accumulatedFees([feeTreasury.account.address])) +
            (await vault.read.accumulatedFees([feeOps.account.address]));
          const contractUsdc = await usdc.read.balanceOf([vault.address]);

          assert.equal(
            sumBalances + escrow + sumFees,
            contractUsdc,
            `INV-Accounting violado tras op ${op.kind}: balances=${sumBalances} + escrow=${escrow} + fees=${sumFees} != contract=${contractUsdc}`,
          );
        }
      }),
      { numRuns: NUM_RUNS_ACCOUNTING, endOnFailure: true },
    );
  });
});
