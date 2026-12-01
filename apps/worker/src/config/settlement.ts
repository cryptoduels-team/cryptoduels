/**
 * Settlement consensus composition (odd/tasks/permissionless-settlement.md,
 * T2+T3 wiring).
 *
 * Lives in config/ (env-audits.ts / vrf-oracle.ts precedent): the heavy wiring
 * stays OUT of bootstrap.ts, which is at its 400-line cap — bootstrap makes a
 * single `createSettlementController(...)` call and passes the result to the
 * WsServer deps.
 *
 * The ATTESTOR key follows the vrf-oracle convention: optional env, empty =
 * module disabled (logged `settle:attestor_disabled`, submission falls back to
 * the existing operator resolveSkillDuel path).
 */

import type { Redis } from 'ioredis';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { Clients } from '../operator/clients.js';
import type { NonceQueue } from '../operator/nonce-queue.js';
import { createAttestationSignerIfConfigured } from '../settlement/attestation-signer.js';
import { ConsensusStore } from '../settlement/consensus.js';
import { SettlementController } from '../settlement/controller.js';
import { submitSettledSkillDuel } from '../settlement/submission.js';

/** Contract seed for `duelExpirationBlocks` (CryptoDuelsVault.sol:68 — V9 seeds 450 = 15 min @ 2 s). */
const DUEL_EXPIRATION_BLOCKS_DEFAULT = 450;
/** Ronin block time (2 s on Saigon — see the CANCEL_DELAY comment in the vault). */
const BLOCK_TIME_SECONDS = 2;

/**
 * Consensus-record TTL ≈ the on-chain duel lifetime. The env value is a
 * fallback (0 = the reaper reads the on-chain value); use the contract seed
 * when unset — never CLAMP an explicit operator value upward (the on-chain
 * lifetime is the truth; a longer Redis TTL only leaves stale keys, a shorter
 * one must be the operator's explicit choice). A record expiring early is
 * harmless: a fresh report re-proposes and the on-chain `DuelNotActive` check
 * backstops any stale settlement.
 */
function consensusTtlSeconds(config: Config): number {
  const blocks =
    config.duelExpirationBlocks > 0 ? config.duelExpirationBlocks : DUEL_EXPIRATION_BLOCKS_DEFAULT;
  return blocks * BLOCK_TIME_SECONDS;
}

export interface SettlementBootstrapDeps {
  readonly clients: Clients;
  readonly nonceQueue: NonceQueue;
  readonly config: Config;
  readonly redis: Redis;
  readonly duelState: DuelStateManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly sessions: ISessionManager;
  readonly duelCreator: DuelCreator;
}

/** Build the settlement consensus controller (T2) with the T3 submission seam. */
export function createSettlementController(deps: SettlementBootstrapDeps): SettlementController {
  const { clients, nonceQueue, config, redis, duelState, matchmaking, sessions, duelCreator } =
    deps;
  // The key is already validated + normalized by env-validator (T1): empty = disabled.
  const attestor = createAttestationSignerIfConfigured(config.attestorPrivateKey);

  return new SettlementController({
    store: new ConsensusStore({ redis, ttlSeconds: consensusTtlSeconds(config) }),
    duelState,
    sessions,
    matchmaking,
    logger,
    submit: (duel, winner, replayHash) =>
      submitSettledSkillDuel(
        {
          publicClient: clients.publicClient,
          walletClient: clients.walletClient,
          nonceQueue,
          chainId: config.chainId,
          vaultAddress: config.vaultAddress as `0x${string}`,
          // The signing OBJECT (not the address string): viem's writeContract
          // signs locally only with an account object — an address string
          // makes it emit wallet_sendTransaction, which public RPCs reject
          // with HTTP 400 (T5-B e2e finding, 2026-11-22: the attested
          // settlement path failed at the RPC on its first live run).
          account: clients.operatorAccount,
          attestor,
          operatorResolveSkillDuel: (duelId, w, r) => duelCreator.resolveSkillDuel(duelId, w, r),
        },
        { duelId: duel.duelId, winner, replayHash },
      ),
  });
}
