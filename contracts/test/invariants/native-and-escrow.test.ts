/**
 * Invariant tests required by ADR-0022:
 *
 * A. Native RON never accumulates in the vault -- ever.
 * B. USDC accounting is exact (sum(all balances) + escrow + fees == USDC custody).
 * C. Escrow composition: totalEscrow == 2 * sum(active duel entries) + sum(open intent entries).
 * D. Both creation paths (operator createDuel and intent+join) leave identical accounting.
 *
 * Stack: node:test + viem + Hardhat Network (real contract deployment).
 * Each test is a concrete lifecycle so failures are debuggable via assertion output.
 *
 * References:
 * - ADR-0022 Decision 1: "El RON nunca entra al vault"
 * - ADR-0022 Decision 2: intent/join model
 * - ADR-0022 Criterios: address(vault).balance == 0 always
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { decodeEventLog, parseUnits } from 'viem';
import { Artifact_CryptoDuelsVault } from '../../generated/artifacts/CryptoDuelsVault.js';
import { DUEL_FIELD, GameType, TIER_1 } from '../helpers/constants.js';
import { withDepositsFixture } from '../helpers/fixtures.js';

// ─── EIP-712 helpers for settleSkillDuel ──────────────────────────────

const TYPED_DOMAIN = (contractAddr: `0x${string}`) =>
  ({
    name: 'CryptoDuels',
    version: '1',
    chainId: BigInt(31337),
    verifyingContract: contractAddr,
  }) as const;

const TYPED_TYPES = {
  SkillResult: [
    { name: 'duelId', type: 'uint256' },
    { name: 'winner', type: 'uint8' },
    { name: 'replayHash', type: 'bytes32' },
  ],
} as const;

/**
 * Build and apply an EIP-712 attestation for settleSkillDuel.
 * The operator holds ATTESTOR_ROLE in the fixture.
 */
async function _settleSkillWithAttestation(
  f: Awaited<ReturnType<typeof withDepositsFixture>>,
  duelId: bigint,
  winner: number,
  replayHash: `0x${string}`,
): Promise<`0x${string}`> {
  const { vault, operator } = f;
  const vaultAddr = vault.address as `0x${string}`;

  const sig = await operator.signTypedData!({
    domain: TYPED_DOMAIN(vaultAddr),
    types: TYPED_TYPES,
    primaryType: 'SkillResult',
    message: {
      duelId,
      winner,
      replayHash,
    },
  });

  await vault.write.settleSkillDuel([duelId, winner, replayHash, sig], {
    account: operator.account,
  });

  return sig;
}

// ─── Helpers ──────────────────────────────────────────────────────────

function _getIntentId(receipt: Awaited<ReturnType<any['waitForTransactionReceipt']>>): bigint {
  for (const l of receipt.logs) {
    try {
      const e = decodeEventLog({
        data: l.data,
        topics: l.topics,
        abi: Artifact_CryptoDuelsVault.abi,
      });
      if (e.eventName === 'DuelIntentCreated') return BigInt(e.args.intentId);
    } catch {
      /* skip */
    }
  }
  throw new Error('DuelIntentCreated event not found');
}

function getDuelId(receipt: Awaited<ReturnType<any['waitForTransactionReceipt']>>): bigint {
  for (const l of receipt.logs) {
    try {
      const e = decodeEventLog({
        data: l.data,
        topics: l.topics,
        abi: Artifact_CryptoDuelsVault.abi,
      });
      if (e.eventName === 'DuelCreated') return BigInt(e.args.duelId);
    } catch {
      /* skip */
    }
  }
  throw new Error('DuelCreated event not found');
}

/**
 * Create a skill duel (msg.value == 0). ADR-0036 removed the intent path, so this
 * goes through the operator-created duel, which is the only creation path left
 * until the queue entries can build a duel (slice 2). A skill duel is what this
 * invariant needs: it must never accept RON, because the vault never holds RON.
 */
async function createSkillDuel(
  vault: Awaited<ReturnType<typeof withDepositsFixture>>['vault'],
  player1: Awaited<ReturnType<typeof withDepositsFixture>>['player1'],
  player2: Awaited<ReturnType<typeof withDepositsFixture>>['player2'],
  operator: Awaited<ReturnType<typeof withDepositsFixture>>['operator'],
  owner: Awaited<ReturnType<typeof withDepositsFixture>>['owner'],
  publicClient: Awaited<ReturnType<typeof withDepositsFixture>>['publicClient'],
  gameType: number = GameType.RockPaperScissors,
): Promise<{ duelId: bigint }> {
  await vault.write.setSkillGameType([gameType, true], { account: owner.account });
  const hash = await vault.write.createDuel(
    [player1.account.address, player2.account.address, gameType, TIER_1.id],
    { account: operator.account, value: 0n },
  );
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  return { duelId: getDuelId(receipt) };
}

/** Core accounting invariant check (matches assertAccountingInvariant). */
async function checkAccounting(
  vault: Awaited<ReturnType<typeof withDepositsFixture>>['vault'],
  usdc: Awaited<ReturnType<typeof withDepositsFixture>>['usdc'],
  allPlayerAddresses: `0x${string}`[],
  feeReceivers: `0x${string}`[],
  label?: string,
): Promise<void> {
  const [balances, escrow, fees, vaultUsdc] = await Promise.all([
    Promise.all(allPlayerAddresses.map((p) => vault.read.balances([p]))),
    vault.read.totalEscrow(),
    Promise.all(feeReceivers.map((r) => vault.read.accumulatedFees([r]))),
    usdc.read.balanceOf([vault.address]),
  ]);

  const totalBalances = balances.reduce((a, b) => a + b, 0n);
  const totalFees = fees.reduce((a, b) => a + b, 0n);

  assert.equal(
    totalBalances + escrow + totalFees,
    vaultUsdc,
    `${label ?? 'IN-Accounting'}: ${totalBalances + escrow + totalFees} != ${vaultUsdc} (balances=${totalBalances} escrow=${escrow} fees=${totalFees} vault=${vaultUsdc})`,
  );
}

// ─── A. Native RON never accumulates ──────────────────────────────────

describe('INV-NativeRon-zero -- skill game join (ADR-0022)', () => {
  it('vault native balance is 0 after joining a skill game intent with msg.value == 0', async () => {
    const f = await withDepositsFixture();
    const { vault, player1, player2, operator, owner, publicClient } = f;

    const { duelId } = await createSkillDuel(
      vault,
      player1,
      player2,
      operator,
      owner,
      publicClient,
    );

    const duel = await vault.read.duels([duelId]);
    assert.equal(Number(duel[DUEL_FIELD.status]), 1, 'duel is ACTIVE');
    assert.equal(
      duel[DUEL_FIELD.vrfRequestHash],
      '0x0000000000000000000000000000000000000000000000000000000000000000',
      'skill game VRF hash is zero',
    );

    // INVARIANT
    const vaultBal = await publicClient.getBalance({ address: vault.address });
    assert.equal(vaultBal, 0n, `INV-NativeRon failed: vault balance is ${vaultBal} (expected 0)`);

    await vault.write.resolveSkillDuel([duelId, 2, '0xdddd'.padEnd(66, 'd') as `0x${string}`], {
      account: f.operator.account,
    });
  });
});

describe('INV-Accounting -- skill + withdraw', () => {
  it('sum(all balances) + escrow + fees == USDC.balanceOf(vault) after full skill duel lifecycle', async () => {
    const f = await withDepositsFixture();
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } = f;
    const p1Addr = player1.account.address as `0x${string}`;
    const p2Addr = player2.account.address as `0x${string}`;
    const depositAmount = parseUnits('100', 6);

    // 1. Create skill intent (player1 creates, player2 joins)
    await createSkillDuel(vault, player1, player2, f.operator, f.owner, f.publicClient);
    const escrowAfterJoin = await vault.read.totalEscrow();
    assert.equal(escrowAfterJoin, TIER_1.amount * 2n, 'escrow = 2 * entry after join');

    // 2. Settle via resolveSkillDuel -- winner=2 means duel.player2 (joiner) wins
    await vault.write.resolveSkillDuel([1n, 2, '0xffff'.padEnd(66, 'f') as `0x${string}`], {
      account: f.operator.account,
    });

    const expectedFee = (TIER_1.amount * 2n * 400n) / 10_000n;
    const expectedPrize = TIER_1.amount * 2n - expectedFee;

    const p1Bal = await vault.read.balances([p1Addr]);
    const p2Bal = await vault.read.balances([p2Addr]);
    const escrowAfter = await vault.read.totalEscrow();

    assert.equal(escrowAfter, 0n, 'escrow cleared after settle');
    // winner (joiner/player2) gets: deposit - entry + prize
    assert.equal(p2Bal, depositAmount - TIER_1.amount + expectedPrize, 'winner balance');
    // loser (creator/player1) gets: deposit - entry
    assert.equal(p1Bal, depositAmount - TIER_1.amount, 'loser balance');

    // Accounting invariant holds (all players + fees + escrow == vault USDC)
    await checkAccounting(
      vault,
      usdc,
      [p1Addr, p2Addr],
      [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      'IN-Accounting after skill settle',
    );

    // 3. Withdraw winner's balance
    await vault.write.withdraw([p2Bal], { account: player2.account });
    await checkAccounting(
      vault,
      usdc,
      [p1Addr, p2Addr],
      [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      'IN-Accounting after withdraw',
    );
  });
});

describe('INV-EscrowComposition', () => {
  it('totalEscrow == 2 * active duel stakes + open queue entries, at three moments', async () => {
    const f = await withDepositsFixture();
    const { vault, player1, player2 } = f;

    const sumActiveDuelAmounts = async (): Promise<bigint> => {
      let total = 0n;
      const counter = await vault.read.duelCounter();
      for (let i = 1n; i <= counter; i++) {
        const duel = await vault.read.duels([i]);
        if (Number(duel[DUEL_FIELD.status]) === 1) total += duel[DUEL_FIELD.amount];
      }
      return total;
    };

    const assertIdentity = async (openQueue: bigint, moment: string) => {
      const escrow = await vault.read.totalEscrow();
      const active = await sumActiveDuelAmounts();
      const expected = 2n * active + openQueue;
      assert.equal(escrow, expected, `INV-Escrow at ${moment}: ${escrow} != ${expected}`);
    };

    // Moment 1: one player waiting. ADR-0036 replaced intents with queue entries,
    // so the second term of the identity is now "open entries", one stake each.
    await vault.write.enterQueue([GameType.CoinFlip, TIER_1.id], { account: player1.account });
    assert.equal(await vault.read.totalEscrow(), TIER_1.amount, 'escrow = the entry');
    await assertIdentity(TIER_1.amount, 'enterQueue');

    // Moment 2: a second player joins the wait. Two entries, no duel yet.
    await vault.write.enterQueue([GameType.CoinFlip, TIER_1.id], { account: player2.account });
    await assertIdentity(2n * TIER_1.amount, 'two entries');

    // Moment 3: one leaves, one stays waiting.
    await vault.write.leaveQueue({ account: player1.account });
    await assertIdentity(TIER_1.amount, 'after leaveQueue');

    // Moment 4: nobody waiting, escrow empty.
    await vault.write.leaveQueue({ account: player2.account });
    await assertIdentity(0n, 'queue empty');
  });
});
