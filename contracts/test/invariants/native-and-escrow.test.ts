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
import { decodeEventLog, parseUnits, toHex } from 'viem';
import { Artifact_CryptoDuelsVault } from '../../generated/artifacts/CryptoDuelsVault.js';
import { DUEL_FIELD, GameType, TIER_1 } from '../helpers/constants.js';
import { resolveDuelWithSeed } from '../helpers/duels.js';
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
async function settleSkillWithAttestation(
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
      duelId: duelId.toString(),
      winner: String(winner),
      replayHash,
    },
  });

  await vault.write.settleSkillDuel([duelId, winner, replayHash, sig], {
    account: operator.account,
  });

  return sig;
}

// ─── Helpers ──────────────────────────────────────────────────────────

function getIntentId(receipt: Awaited<ReturnType<any['waitForTransactionReceipt']>>): bigint {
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
 * Create a skill duel (msg.value == 0) through the intent path.
 * @param creatorAddr  -- who creates the intent (becomes duel.player1)
 * @param joinerAddr   -- who joins (becomes duel.player2)
 * Returns { duelId, intentId }.
 */
async function createSkillDuelIntent(
  vault: Awaited<ReturnType<typeof withDepositsFixture>>['vault'],
  creatorAddr: Awaited<ReturnType<typeof withDepositsFixture>>['player1'],
  joinerAddr: Awaited<ReturnType<typeof withDepositsFixture>>['player2'],
  owner: Awaited<ReturnType<typeof withDepositsFixture>>['owner'],
  publicClient: Awaited<ReturnType<typeof withDepositsFixture>>['publicClient'],
  gameType: number = GameType.RockPaperScissors,
): Promise<{ duelId: bigint; intentId: bigint }> {
  await vault.write.setSkillGameType([gameType, true], { account: owner.account });

  const createHash = await vault.write.createDuelIntent([gameType, TIER_1.id], {
    account: creatorAddr.account,
  });
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });
  const intentId = getIntentId(createReceipt);

  const joinHash = await vault.write.joinDuel([intentId], {
    account: joinerAddr.account,
    value: 0n,
  });
  const joinReceipt = await publicClient.waitForTransactionReceipt({ hash: joinHash });
  const duelId = getDuelId(joinReceipt);

  return { duelId, intentId };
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

describe('INV-NativeRon-zero -- chance game join (ADR-0022)', () => {
  it('vault native balance is 0 after joining a chance game intent with msg.value > 0', async () => {
    const f = await withDepositsFixture();
    const { vault, player1, player2, owner, publicClient } = f;

    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });
    await vault.write.createDuelIntent([GameType.CoinFlip, TIER_1.id], {
      account: player1.account,
    });

    const vaultBalBefore = await publicClient.getBalance({ address: vault.address });
    assert.equal(vaultBalBefore, 0n, 'vault native is zero before chance join');

    const vrfFee = 100_000_000_000_000_000n; // 0.1 RON
    const joinHash = await vault.write.joinDuel([0n], {
      account: player2.account,
      value: vrfFee,
    });
    await publicClient.waitForTransactionReceipt({ hash: joinHash });

    // INVARIANT
    const vaultBalAfter = await publicClient.getBalance({ address: vault.address });
    assert.equal(
      vaultBalAfter,
      0n,
      `INV-NativeRon failed: vault balance is ${vaultBalAfter} (expected 0), msg.value=${vrfFee}`,
    );

    const duel = await vault.read.duels([1n]);
    assert.equal(Number(duel[DUEL_FIELD.status]), 1, 'duel is ACTIVE');

    await resolveDuelWithSeed({ vault, vrfCoordinator: f.vrfCoordinator, duelId: 1n, seed: 0n });
  });
});

describe('INV-NativeRon-zero -- skill game join (ADR-0022)', () => {
  it('vault native balance is 0 after joining a skill game intent with msg.value == 0', async () => {
    const f = await withDepositsFixture();
    const { vault, player1, player2, owner, publicClient } = f;

    const { duelId } = await createSkillDuelIntent(vault, player1, player2, owner, publicClient);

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

describe('INV-NativeRon-zero -- cancel intent (ADR-0022)', () => {
  it('vault native balance is 0 after creating and canceling an intent', async () => {
    const { vault, player1, publicClient } = await withDepositsFixture();

    const vaultBalBefore = await publicClient.getBalance({ address: vault.address });
    assert.equal(vaultBalBefore, 0n, 'vault native is zero before create');

    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player1.account,
    });
    await vault.write.cancelDuelIntent([0n], { account: player1.account });

    // INVARIANT
    const vaultBalAfter = await publicClient.getBalance({ address: vault.address });
    assert.equal(
      vaultBalAfter,
      0n,
      `INV-NativeRon failed after cancel: vault balance is ${vaultBalAfter} (expected 0)`,
    );
    assert.equal(vaultBalAfter, vaultBalBefore, 'native balance unchanged by cancel');
  });
});

describe('INV-NativeRon-zero -- expire intent (ADR-0022)', () => {
  it('vault native balance is 0 after creating and expiring an intent', async () => {
    const { vault, player1, testClient, publicClient } = await withDepositsFixture();

    const vaultBalBefore = await publicClient.getBalance({ address: vault.address });
    assert.equal(vaultBalBefore, 0n, 'vault native is zero before create');

    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player1.account,
    });
    await testClient.request({ method: 'evm_increaseTime', params: [toHex(120n)] });
    await testClient.mine({ blocks: 1 });
    await vault.write.expireDuelIntent([0n], { account: player1.account });

    // INVARIANT
    const vaultBalAfter = await publicClient.getBalance({ address: vault.address });
    assert.equal(
      vaultBalAfter,
      0n,
      `INV-NativeRon failed after expire: vault balance is ${vaultBalAfter} (expected 0)`,
    );
    assert.equal(vaultBalAfter, vaultBalBefore, 'native balance unchanged by expire');
  });
});

describe('INV-NativeRon-zero -- combined sequence (ADR-0022)', () => {
  it('vault native balance is 0 after: chance-join + skill-join + cancel + expire', async () => {
    const f = await withDepositsFixture();
    const { vault, player1, player2, owner, publicClient, testClient, vrfCoordinator } = f;

    // 1. Chance game through intent path (msg.value > 0)
    await vault.write.setSkillGameType([GameType.CoinFlip, false], { account: owner.account });
    await vault.write.createDuelIntent([GameType.CoinFlip, TIER_1.id], {
      account: player1.account,
    });
    await vault.write.joinDuel([0n], { account: player2.account, value: 100_000_000_000_000_000n });
    await resolveDuelWithSeed({ vault, vrfCoordinator, duelId: 1n, seed: 0n });

    // 2. Skill game through intent path (msg.value == 0)
    await createSkillDuelIntent(vault, player1, player2, owner, publicClient);
    await vault.write.resolveSkillDuel([2n, 2, '0xeeee'.padEnd(66, 'e') as `0x${string}`], {
      account: f.operator.account,
    });

    // 3. Cancel a new intent
    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player1.account,
    });
    await vault.write.cancelDuelIntent([2n], { account: player1.account });

    // 4. Expire a new intent
    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player2.account,
    });
    await testClient.request({ method: 'evm_increaseTime', params: [toHex(120n)] });
    await testClient.mine({ blocks: 1 });
    await vault.write.expireDuelIntent([3n], { account: player2.account });

    // INVARIANT after entire combined sequence
    const vaultBal = await publicClient.getBalance({ address: vault.address });
    assert.equal(
      vaultBal,
      0n,
      `INV-NativeRon failed combined: vault balance is ${vaultBal} (expected 0)`,
    );
  });
});

// ─── B. USDC accounting is exact ─────────────────────────────────────

describe('INV-Accounting -- skill + withdraw', () => {
  it('sum(all balances) + escrow + fees == USDC.balanceOf(vault) after full skill duel lifecycle', async () => {
    const f = await withDepositsFixture();
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } = f;
    const p1Addr = player1.account.address as `0x${string}`;
    const p2Addr = player2.account.address as `0x${string}`;
    const depositAmount = parseUnits('100', 6);

    // 1. Create skill intent (player1 creates, player2 joins)
    await createSkillDuelIntent(vault, player1, player2, f.owner, f.publicClient);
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

describe('INV-Accounting -- cancel intent', () => {
  it('sum(all balances) + escrow + fees == USDC.balanceOf(vault) after canceling intent', async () => {
    const f = await withDepositsFixture();
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps } = f;
    const p1Addr = player1.account.address as `0x${string}`;
    const p2Addr = player2.account.address as `0x${string}`;
    const depositAmount = parseUnits('100', 6);

    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player1.account,
    });
    await vault.write.cancelDuelIntent([0n], { account: player1.account });

    // Both players have their original deposits back
    const p1Bal = await vault.read.balances([p1Addr]);
    const p2Bal = await vault.read.balances([p2Addr]);
    const escrow = await vault.read.totalEscrow();

    assert.equal(escrow, 0n, 'escrow cleared after cancel');
    assert.equal(p1Bal, depositAmount, 'creator balance restored');
    assert.equal(p2Bal, depositAmount, 'other player balance unchanged');

    await checkAccounting(
      vault,
      usdc,
      [p1Addr, p2Addr],
      [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      'IN-Accounting after cancel',
    );
  });
});

describe('INV-Accounting -- expire intent', () => {
  it('sum(all balances) + escrow + fees == USDC.balanceOf(vault) after expiring intent', async () => {
    const f = await withDepositsFixture();
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps, testClient } = f;
    const p1Addr = player1.account.address as `0x${string}`;
    const p2Addr = player2.account.address as `0x${string}`;
    const depositAmount = parseUnits('100', 6);

    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player1.account,
    });
    await testClient.request({ method: 'evm_increaseTime', params: [toHex(120n)] });
    await testClient.mine({ blocks: 1 });
    await vault.write.expireDuelIntent([0n], { account: player1.account });

    const p1Bal = await vault.read.balances([p1Addr]);
    const p2Bal = await vault.read.balances([p2Addr]);
    const escrow = await vault.read.totalEscrow();

    assert.equal(escrow, 0n, 'escrow cleared after expire');
    assert.equal(p1Bal, depositAmount, 'creator balance restored');
    assert.equal(p2Bal, depositAmount, 'other player balance unchanged');

    await checkAccounting(
      vault,
      usdc,
      [p1Addr, p2Addr],
      [feeRON.account.address, feeTreasury.account.address, feeOps.account.address],
      'IN-Accounting after expire',
    );
  });
});

// ─── C. Escrow composition ───────────────────────────────────────────

describe('INV-EscrowComposition', () => {
  it('totalEscrow == 2 * sum(active duel entries) + sum(open intent entries) at three moments', async () => {
    const f = await withDepositsFixture();
    const { vault, player1, player2, owner } = f;

    const sumActiveDuelAmounts = async (): Promise<bigint> => {
      let total = 0n;
      const counter = await vault.read.duelCounter();
      for (let i = 1n; i <= counter; i++) {
        const duel = await vault.read.duels([i]);
        if (Number(duel[DUEL_FIELD.status]) === 1) {
          total += duel[DUEL_FIELD.amount];
        }
      }
      return total;
    };

    const sumOpenIntentAmounts = async (): Promise<bigint> => {
      let total = 0n;
      const nextId = await vault.read.getNextIntentId();
      for (let i = 0n; i < nextId; i++) {
        const intent = await vault.read.readDuelIntent([i]);
        if (intent[5] === true) {
          total += intent[1];
        }
      }
      return total;
    };

    // Moment 1: after intent is created
    await vault.write.setSkillGameType([GameType.RockPaperScissors, true], {
      account: owner.account,
    });
    await vault.write.createDuelIntent([GameType.RockPaperScissors, TIER_1.id], {
      account: player1.account,
    });

    let escrow = await vault.read.totalEscrow();
    let activeSum = await sumActiveDuelAmounts();
    let openSum = await sumOpenIntentAmounts();

    assert.equal(
      Number(await vault.read.getOpenIntentCount([player1.account.address])),
      1,
      'open intent count is 1',
    );
    assert.equal(escrow, TIER_1.amount, `escrow=${escrow} entry=${TIER_1.amount}`);
    assert.equal(activeSum, 0n, 'no active duels yet');
    assert.equal(openSum, TIER_1.amount, 'open intents sum = entry');
    // totalEscrow == 2 * activeSum + openSum  (each active duel has 2 players, each intent has 1 player)
    assert.equal(
      escrow,
      2n * activeSum + openSum,
      `INV-Escrow at create: ${escrow} != 2*${activeSum}+${openSum}`,
    );

    // Moment 2: after duel is joined
    await vault.write.joinDuel([0n], { account: player2.account, value: 0n });

    escrow = await vault.read.totalEscrow();
    activeSum = await sumActiveDuelAmounts();
    openSum = await sumOpenIntentAmounts();

    assert.equal(Number(await vault.read.activeDuelCount()), 1, 'active duel count=1');
    assert.equal(
      Number(await vault.read.getOpenIntentCount([player1.account.address])),
      0,
      'open count=0',
    );
    assert.equal(escrow, TIER_1.amount * 2n, 'escrow=2*entry');
    assert.equal(
      activeSum,
      TIER_1.amount,
      'active sum=single entry (sum of duel.amount for each active duel)',
    );
    assert.equal(openSum, 0n, 'no open intents');
    assert.equal(
      escrow,
      2n * activeSum + openSum,
      `INV-Escrow at join: ${escrow} != 2*${activeSum}+${openSum}`,
    );

    // Moment 3: after duel settles
    await vault.write.resolveSkillDuel([1n, 2, '0xaaaa'.padEnd(66, 'a') as `0x${string}`], {
      account: f.operator.account,
    });

    escrow = await vault.read.totalEscrow();
    activeSum = await sumActiveDuelAmounts();
    openSum = await sumOpenIntentAmounts();

    assert.equal(escrow, 0n, 'escrow cleared');
    assert.equal(activeSum, 0n, 'no active duels');
    assert.equal(openSum, 0n, 'no open intents');
    assert.equal(
      escrow,
      2n * activeSum + openSum,
      `INV-Escrow at settle: ${escrow} != 2*${activeSum}+${openSum}`,
    );
  });
});

// ─── D. Both creation paths agree ────────────────────────────────────

describe('INV-CreationPathsAgree', () => {
  it('operator createDuel and intent+join leave identical accounting after both settle', async () => {
    const f = await withDepositsFixture();
    const { vault, usdc, player1, player2, feeRON, feeTreasury, feeOps, operator } = f;
    const p1Addr = player1.account.address as `0x${string}`;
    const p2Addr = player2.account.address as `0x${string}`;
    const depositAmount = parseUnits('100', 6);

    // Path A: operator createDuel (chance game)
    await vault.write.createDuel([p1Addr, p2Addr, GameType.CoinFlip, TIER_1.id], {
      account: operator.account,
      value: 100_000_000_000_000_000n,
    });

    // seed=0 → player1 wins (CoinFlip: even = P1)
    await resolveDuelWithSeed({ vault, vrfCoordinator: f.vrfCoordinator, duelId: 1n, seed: 0n });

    const [fRoa, fToa, fOoa] = await Promise.all([
      vault.read.accumulatedFees([feeRON.account.address]),
      vault.read.accumulatedFees([feeTreasury.account.address]),
      vault.read.accumulatedFees([feeOps.account.address]),
    ]);

    const prizeA = TIER_1.amount * 2n - (TIER_1.amount * 2n * 400n) / 10_000n;
    const feeA = (TIER_1.amount * 2n * 400n) / 10_000n;

    const p1BalA = await vault.read.balances([p1Addr]);
    const p2BalA = await vault.read.balances([p2Addr]);
    const escrowA = await vault.read.totalEscrow();

    assert.equal(p1BalA, depositAmount - TIER_1.amount + prizeA, 'path A p1 (winner)');
    assert.equal(p2BalA, depositAmount - TIER_1.amount, 'path A p2 (loser)');
    assert.equal(escrowA, 0n, 'path A escrow=0');
    assert.equal(fRoa + fToa + fOoa, feeA, 'path A fee');

    // Path B: intent + join (skill game) + EIP-712 settle
    // player2 creates intent, player1 joins → duel.player1=player2, duel.player2=player1
    await createSkillDuelIntent(vault, player2, player1, f.owner, f.publicClient);

    // winner=2 → prize to duel.player2 = player1 (joiner)
    await settleSkillWithAttestation(f, 2n, 2, '0xcccc'.padEnd(66, 'c') as `0x${string}`);

    const [fRob, fTob, fOob] = await Promise.all([
      vault.read.accumulatedFees([feeRON.account.address]),
      vault.read.accumulatedFees([feeTreasury.account.address]),
      vault.read.accumulatedFees([feeOps.account.address]),
    ]);

    const prizeB = TIER_1.amount * 2n - (TIER_1.amount * 2n * 400n) / 10_000n;
    const feeB = (TIER_1.amount * 2n * 400n) / 10_000n;

    // After Path A: p1 balance = deposit - entry + prizeA, p2 = deposit - entry
    // Path B carryover: p1 joins (debits entry), p2 creates intent (debits entry)
    // winner=2 in Path B → prize to duel.player2 = player1 (joiner)
    const p1CarryoverA = depositAmount - TIER_1.amount + prizeA; // p1 balance after path A
    const p2CarryoverA = depositAmount - TIER_1.amount; // p2 balance after path A

    const p1BalB = await vault.read.balances([p1Addr]);
    const p2BalB = await vault.read.balances([p2Addr]);
    const escrowB = await vault.read.totalEscrow();

    // p1 (joiner/winner in path B): carryover from A - entry + prizeB
    // p2 (creator/loser in path B): carryover from A - entry
    assert.equal(
      p1BalB,
      p1CarryoverA - TIER_1.amount + prizeB,
      'path B p1 (joiner/winner, carryover from A)',
    );
    assert.equal(
      p2BalB,
      p2CarryoverA - TIER_1.amount,
      'path B p2 (creator/loser, carryover from A)',
    );
    assert.equal(escrowB, 0n, 'path B escrow=0');

    // After Path B: additional fees from Path B settlement only
    const feeDeltaB = fRob + fTob + fOob - (fRoa + fToa + fOoa);

    // Cross-path agreement: same money flow, different addresses
    assert.equal(escrowA, escrowB, `escrow equal: A=${escrowA} B=${escrowB}`);
    assert.equal(feeDeltaB, feeB, `path B additional fee equals expected`);
    // Total USDC should be conserved: both players' deposits
    assert.equal(
      p1BalB + p2BalB + escrowB + fRob + fTob + fOob,
      depositAmount * 2n,
      'total USDC conserved after both paths',
    );
    assert.equal(
      p1BalA + p2BalA + escrowA + fRoa + fToa + fOoa,
      depositAmount * 2n,
      'total USDC conserved after path A',
    );
    assert.equal(
      p1BalA + p2BalA + escrowA + fRoa + fToa + fOoa,
      await usdc.read.balanceOf([vault.address]),
      'IN-Accounting holds',
    );
  });
});
