/**
 * TDD for the T3 settlement submission path.
 *
 * odd/tasks/permissionless-settlement.md TDD items:
 *  (b) agreement triggers submission — the attested path signs with the T1
 *      signer (DI fake), submits `settleSkillDuel(duelId, winner, replayHash,
 *      attestation)` through the NonceQueue under the `settleSkill:<duelId>`
 *      key (one logical settlement per duel), with simulate-then-write.
 *  (e) attestor disabled (ATTESTOR_PRIVATE_KEY empty) → logs
 *      `settle:attestor_disabled` and falls back to the EXISTING operator
 *      `resolveSkillDuel` path — the signer is never called.
 *
 * ADR-0033 drop ladder: a failed submission is logged ONCE and dropped —
 * no retry loop (the nonce queue is entered at most once).
 */

import type { WalletClient } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { createAttestationSignerIfConfigured } from './attestation-signer.js';
import { type SettleSubmitDeps, submitSettledSkillDuel } from './submission.js';

const DUEL_ID = 4242n;
const REPLAY_HASH = `0x${'ab'.repeat(32)}` as const;
const TX_HASH = `0x${'cd'.repeat(32)}` as const;
const OPERATOR = `0x${'99'.repeat(20)}` as const;
const VAULT = `0x${'aa'.repeat(20)}` as const;

function makeDeps(overrides: Partial<SettleSubmitDeps> = {}): SettleSubmitDeps & {
  simulate: ReturnType<typeof vi.fn>;
  write: ReturnType<typeof vi.fn>;
  enqueue: ReturnType<typeof vi.fn>;
  operatorResolve: ReturnType<typeof vi.fn>;
} {
  const simulate = vi.fn().mockResolvedValue({ request: { to: VAULT, data: '0x00' } });
  const write = vi.fn().mockResolvedValue(TX_HASH);
  const enqueue = vi.fn(async (_id: string, fn: (nonce: number) => Promise<`0x${string}`>) =>
    fn(7),
  );
  const operatorResolve = vi.fn().mockResolvedValue(TX_HASH);
  return {
    publicClient: { simulateContract: simulate },
    walletClient: { writeContract: write },
    nonceQueue: { enqueue },
    chainId: 2020,
    vaultAddress: VAULT,
    // Signing account OBJECT (PrivateKeyAccount shape) — the type now requires
    // an object account (bare address → wallet_sendTransaction → RPC 400).
    account: {
      address: OPERATOR,
      type: 'local',
      publicKey: '0x',
      sign: vi.fn(),
      signMessage: vi.fn(),
      signTypedData: vi.fn(),
      signTransaction: vi.fn(),
      signAuthorization: vi.fn(),
    } as unknown as NonNullable<WalletClient['account']>,
    attestor: createAttestationSignerIfConfigured(''),
    operatorResolveSkillDuel: operatorResolve,
    simulate,
    write,
    enqueue,
    operatorResolve,
    ...overrides,
  } as SettleSubmitDeps & {
    simulate: ReturnType<typeof vi.fn>;
    write: ReturnType<typeof vi.fn>;
    enqueue: ReturnType<typeof vi.fn>;
    operatorResolve: ReturnType<typeof vi.fn>;
  };
}

// A fixture key (not the operator/attestor key) — purely local signing.
const FIXTURE_KEY = `0x${'12'.repeat(32)}` as const;

describe('attested submission (TDD b)', () => {
  it('signs with the T1 signer and submits settleSkillDuel through the nonce queue', async () => {
    const attestor = createAttestationSignerIfConfigured(FIXTURE_KEY);
    expect(attestor).toBeDefined();
    const deps = makeDeps({ attestor });

    const result = await submitSettledSkillDuel(deps, {
      duelId: DUEL_ID,
      winner: 1,
      replayHash: REPLAY_HASH,
    });

    expect(result.kind).toBe('submitted');
    if (result.kind !== 'submitted') return;
    expect(result.via).toBe('attested');
    expect(result.txHash).toBe(TX_HASH);

    // One logical settlement per duel — the NonceQueue key is settleSkill:<duelId>.
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue.mock.calls[0]?.[0]).toBe('settleSkill:4242');

    // Simulate-then-write (house operator pattern), with the attestation as the 4th arg.
    expect(deps.simulate).toHaveBeenCalledTimes(1);
    const simArgs = deps.simulate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(simArgs.functionName).toBe('settleSkillDuel');
    expect(simArgs.address).toBe(VAULT);
    expect(simArgs.account).toMatchObject({ address: OPERATOR }); // account OBJECT, not a bare address (T5-B fix)
    expect(simArgs.nonce).toBe(7);
    const args = simArgs.args as [bigint, number, string, string];
    expect(args[0]).toBe(DUEL_ID);
    expect(args[1]).toBe(1);
    expect(args[2]).toBe(REPLAY_HASH);
    expect(args[3]).toMatch(/^0x[0-9a-f]{130}$/); // 65-byte (r,s,v) signature
    expect(deps.write).toHaveBeenCalledTimes(1);
  });

  it('maps winner slot 2 to on-chain winner 2', async () => {
    const attestor = createAttestationSignerIfConfigured(FIXTURE_KEY);
    const deps = makeDeps({ attestor });
    await submitSettledSkillDuel(deps, { duelId: DUEL_ID, winner: 2, replayHash: REPLAY_HASH });
    const firstCall = deps.simulate.mock.calls[0];
    const args = (firstCall[0] as { args: [bigint, number] }).args;
    expect(args[1]).toBe(2);
  });

  it('a failed attested submission is dropped ONCE (ADR-0033 — no retry loop)', async () => {
    const attestor = createAttestationSignerIfConfigured(FIXTURE_KEY);
    const simulate = vi.fn().mockRejectedValue(new Error('DuelNotActive: 4242'));
    const write = vi.fn();
    const enqueue = vi.fn(async (_id: string, fn: (nonce: number) => Promise<`0x${string}`>) =>
      fn(7),
    );
    const deps = makeDeps({
      attestor,
      publicClient: { simulateContract: simulate },
      walletClient: { writeContract: write },
      nonceQueue: { enqueue },
    });

    const result = await submitSettledSkillDuel(deps, {
      duelId: DUEL_ID,
      winner: 1,
      replayHash: REPLAY_HASH,
    });

    expect(result).toEqual({ kind: 'dropped', reason: 'submission_failed' });
    // Exactly one nonce-queue entry — no retry loop (ADR-0033 drop ladder).
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('attestor disabled (TDD e)', () => {
  it('falls back to the existing operator resolveSkillDuel path and never signs', async () => {
    const deps = makeDeps();
    expect(deps.attestor).toBeUndefined(); // empty key → disabled (T1 convention)

    const result = await submitSettledSkillDuel(deps, {
      duelId: DUEL_ID,
      winner: 2,
      replayHash: REPLAY_HASH,
    });

    expect(result).toEqual({ kind: 'submitted', via: 'operator', txHash: TX_HASH });
    expect(deps.operatorResolve).toHaveBeenCalledTimes(1);
    expect(deps.operatorResolve).toHaveBeenCalledWith(DUEL_ID, 2, REPLAY_HASH);
    // The attested path must not have run.
    expect(deps.simulate).not.toHaveBeenCalled();
    expect(deps.write).not.toHaveBeenCalled();
    expect(deps.enqueue).not.toHaveBeenCalled();
  });

  it('a failed operator fallback is dropped once', async () => {
    const operatorResolve = vi.fn().mockRejectedValue(new Error('revert: DuelNotActive'));
    const deps = makeDeps({ operatorResolveSkillDuel: operatorResolve });
    const result = await submitSettledSkillDuel(deps, {
      duelId: DUEL_ID,
      winner: 1,
      replayHash: REPLAY_HASH,
    });
    expect(result).toEqual({ kind: 'dropped', reason: 'submission_failed' });
    expect(operatorResolve).toHaveBeenCalledTimes(1);
  });
});

describe('missing replay hash', () => {
  it('drops without touching the chain (the contract rejects a zero hash)', async () => {
    const attestor = createAttestationSignerIfConfigured(FIXTURE_KEY);
    const deps = makeDeps({ attestor });
    const result = await submitSettledSkillDuel(deps, {
      duelId: DUEL_ID,
      winner: 1,
      replayHash: null,
    });
    expect(result).toEqual({ kind: 'dropped', reason: 'missing_replay_hash' });
    expect(deps.simulate).not.toHaveBeenCalled();
    expect(deps.write).not.toHaveBeenCalled();
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.operatorResolve).not.toHaveBeenCalled();
  });
});
