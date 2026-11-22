/**
 * T3 — on-chain submission of an agreed skill-duel settlement.
 *
 * odd/tasks/permissionless-settlement.md: once the consensus layer (T2)
 * reaches `agreed`, this module submits `settleSkillDuel(duelId, winner,
 * replayHash, attestation)` (CryptoDuelsVaultSkill.sol:224-271) with the T1
 * EIP-712 attestation. Anyone can submit the transaction; the recovered signer
 * must hold ATTESTOR_ROLE — the consensus layer only decides WHAT gets
 * attested, this is the last step.
 *
 * Attestor disabled (ATTESTOR_PRIVATE_KEY empty) → logs `settle:attestor_disabled`
 * and falls back to the EXISTING operator `resolveSkillDuel` path (same
 * on-chain settlement, operator key, no attestation). TDD item (e).
 *
 * Failure policy — ADR-0033 drop ladder: an on-chain submission failure is
 * LOGGED ONCE and dropped. There is no retry loop: the duel stays ACTIVE
 * on-chain, another attester can still settle it permissionlessly, and the
 * reaper/permissionless expiry is the backstop. The worker never burns gas
 * chasing a stuck consensus.
 *
 * The `settleSkillDuel` ABI fragment lives here — single consumer (house rule
 * in operator/abi/vault.ts: fragments one consumer needs stay with the
 * consumer). Signature verified against contracts/abi/vault-abi.signatures.json
 * (`function:settleSkillDuel(uint256,uint8,bytes32,bytes)->()`).
 */

import type { Abi, PublicClient, WalletClient } from 'viem';
import { metrics } from '../infra/metrics.js';
import { logger } from '../logger.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import type { AttestationSigner } from './attestation-signer.js';

/** Minimal surface the submission needs from the operator deps — DI seam. */
export interface SettleSubmitDeps {
  readonly publicClient: Pick<PublicClient, 'simulateContract'>;
  readonly walletClient: Pick<WalletClient, 'writeContract'>;
  readonly nonceQueue: Pick<NonceQueue, 'enqueue'>;
  readonly chainId: number;
  readonly vaultAddress: `0x${string}`;
  /**
   * Operator account — the signing OBJECT (PrivateKeyAccount), not the bare
   * address. viem keys the signing transport off the account type: a bare
   * address string makes writeContract emit `wallet_sendTransaction` (the RPC
   * is asked to sign — public nodes reject it with HTTP 400), while an account
   * object signs locally and sends `eth_sendRawTransaction`. The operator path
   * (duel-operator.ts) passes the object; this path must too.
   */
  readonly account: NonNullable<WalletClient['account']>;
  /** T1 signer. `undefined` when ATTESTOR_PRIVATE_KEY is empty (TDD e). */
  readonly attestor: AttestationSigner | undefined;
  /** Existing operator path — the fallback when the attestor is disabled. */
  readonly operatorResolveSkillDuel: (
    duelId: bigint,
    winner: 1 | 2,
    replayHash: `0x${string}`,
  ) => Promise<`0x${string}`>;
}

export interface SettleSubmitArgs {
  readonly duelId: bigint;
  /** Server-resolved winner slot → on-chain slot. */
  readonly winner: 1 | 2;
  readonly replayHash: `0x${string}` | null;
}

export type SettleSubmissionOutcome =
  | {
      readonly kind: 'submitted';
      readonly via: 'attested' | 'operator';
      readonly txHash: `0x${string}`;
    }
  | { readonly kind: 'dropped'; readonly reason: 'missing_replay_hash' | 'submission_failed' };

/**
 * Local ABI fragment — the worker's operator/abi subset does not include
 * `settleSkillDuel` (it is a permissionless entry point, not an operator
 * helper), and operator/abi is not the consumer.
 */
const SETTLE_SKILL_DUEL_FRAGMENT: Abi = [
  {
    type: 'function',
    name: 'settleSkillDuel',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'duelId', type: 'uint256' },
      { name: 'winner', type: 'uint8' },
      { name: 'replayHash', type: 'bytes32' },
      { name: 'attestation', type: 'bytes' },
    ],
    outputs: [],
  },
] as const;

/** NonceQueue key — one logical settlement per duel (house `action:<id>` shape). */
function settleNonceKey(duelId: bigint): string {
  return `settleSkill:${duelId.toString()}`;
}

/**
 * Submit an agreed settlement on-chain.
 *
 * @returns `submitted` when a transaction was sent (attested or operator
 *   fallback); `dropped` when nothing was sent (missing replay hash, or an
 *   ADR-0033 logged failure). Never throws — the caller (controller) treats
 *   every outcome as terminal for this consensus.
 */
export async function submitSettledSkillDuel(
  deps: SettleSubmitDeps,
  args: SettleSubmitArgs,
): Promise<SettleSubmissionOutcome> {
  const { duelId, winner, replayHash } = args;

  // The contract reverts with InvalidReplayHash on a zero/missing hash —
  // there is no attestation to build and no operator call to make. Log + drop.
  if (replayHash === null) {
    // Same alertable signal as a failed submission: players saw 'agreed' but
    // the on-chain leg will not follow — an operator must be able to see
    // silent settlement stalls on /metricsz, not only in logs.
    metrics.settleSubmissionsDropped.increment({ reason: 'missing_replay_hash' });
    logger.warn('settle:submission_dropped', {
      action: 'settle:submission_dropped',
      reason: 'missing_replay_hash',
      duelId: duelId.toString(),
      note:
        'Neither report carried a replay hash and no persisted draw-seed hash exists; ' +
        'the contract requires a non-zero one. The on-chain ladder (cancel/expire) backstops the duel.',
    });
    return { kind: 'dropped', reason: 'missing_replay_hash' };
  }

  if (deps.attestor === undefined) {
    // TDD (e): attestor disabled → fall back to the existing operator path.
    logger.info('settle:attestor_disabled', {
      action: 'settle:attestor_disabled',
      duelId: duelId.toString(),
      winner,
      fallback: 'operator resolveSkillDuel',
    });
    try {
      const txHash = await deps.operatorResolveSkillDuel(duelId, winner, replayHash);
      logger.info('settle:submitted', {
        action: 'settle:submitted',
        duelId: duelId.toString(),
        winner,
        txHash,
        via: 'operator',
        note: 'attestor disabled — existing operator resolveSkillDuel path',
      });
      return { kind: 'submitted', via: 'operator', txHash };
    } catch (err) {
      return dropSubmission(deps, duelId, 'operator', err);
    }
  }

  const attestor = deps.attestor;
  try {
    const attestation = await attestor.sign({
      duelId,
      winner,
      replayHash,
      chainId: deps.chainId,
      vaultAddress: deps.vaultAddress,
    });

    const txHash = await deps.nonceQueue.enqueue(settleNonceKey(duelId), async (nonce) => {
      const { request } = await deps.publicClient.simulateContract({
        address: deps.vaultAddress,
        abi: SETTLE_SKILL_DUEL_FRAGMENT,
        functionName: 'settleSkillDuel',
        args: [duelId, winner, replayHash, attestation],
        account: deps.account,
        nonce,
      });
      return deps.walletClient.writeContract(request);
    });

    logger.info('settle:submitted', {
      action: 'settle:submitted',
      duelId: duelId.toString(),
      winner,
      txHash,
      via: 'attested',
    });
    return { kind: 'submitted', via: 'attested', txHash };
  } catch (err) {
    return dropSubmission(deps, duelId, 'attested', err);
  }
}

/**
 * ADR-0033 drop ladder: log the failure once, return `dropped`. No retry
 * loop, no fallback to the operator path (the fallback is reserved for the
 * attestor-DISABLED case, not for a failed attested attempt — a failed
 * attestation may be a role/gas issue the operator path would hit too).
 */
function dropSubmission(
  _deps: SettleSubmitDeps,
  duelId: bigint,
  via: 'attested' | 'operator',
  err: unknown,
): SettleSubmissionOutcome {
  const message = err instanceof Error ? err.message : String(err);
  metrics.settleSubmissionsDropped.increment({ via });
  logger.error('settle:submission_failed', {
    action: 'settle:submission_failed',
    duelId: duelId.toString(),
    via,
    error: message,
    note:
      'ADR-0033 drop ladder — logged once, no retry. The duel stays ACTIVE on-chain; ' +
      'another attester or the reaper/expire ladder backstops it. Players were ' +
      'already shown the agreed/consensus state — this counter is the alertable ' +
      'signal that the on-chain leg did not follow.',
  });
  return { kind: 'dropped', reason: 'submission_failed' };
}
