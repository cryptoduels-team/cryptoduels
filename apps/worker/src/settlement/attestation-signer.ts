/**
 * EIP-712 attestation signer for permissionless `settleSkillDuel`.
 *
 * odd/tasks/permissionless-settlement.md, T1. The on-chain source of truth is
 * `CryptoDuelsVaultSkill.settleSkillDuel` (contracts/contracts/
 * CryptoDuelsVaultSkill.sol:224-271): domain {name:"CryptoDuels", version:"1",
 * chainId, verifyingContract: vault}, struct `SkillResult(duelId, winner,
 * replayHash)`, digest `keccak256("\x19\x01" || domainSeparator ||
 * structHash)`. Anyone can submit a `settleSkillDuel` transaction; the
 * recovered signer MUST hold `ATTESTOR_ROLE`, so this module only produces —
 * never authorizes — the attestation. The consensus layer (T2) decides what
 * gets attested; this module is the last step.
 *
 * Key handling mirrors the vrf-oracle pattern: `ATTESTOR_PRIVATE_KEY` is an
 * optional env var — empty = module disabled, logged as
 * `settle:attestor_disabled`. The signing backend is constructor-injectable
 * so tests never need a real key.
 *
 * @module settlement/attestation-signer
 */

import {
  type Address,
  type Hex,
  hashTypedData,
  recoverAddress,
  type TypedDataDefinition,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { logger } from '../logger.js';

// ── EIP-712 constants (contract source of truth, read-only) ─────────────
// The contract's typehashes (CryptoDuelsVaultSkill.sol:39-45) are
// keccak256 of these exact strings:
//   DOMAIN_TYPE_HASH       = keccak256('EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)')
//   SKILL_RESULT_TYPE_HASH = keccak256('SkillResult(uint256 duelId,uint8 winner,bytes32 replayHash)')
// The test fixtures recompute both digests by hand from these strings to
// prove contract equivalence; viem's hashTypedData consumes them via the
// domain + types objects below.

export const SKILL_RESULT_DOMAIN_NAME = 'CryptoDuels';
export const SKILL_RESULT_DOMAIN_VERSION = '1';

const SKILL_RESULT_TYPES = {
  SkillResult: [
    { name: 'duelId', type: 'uint256' },
    { name: 'winner', type: 'uint8' },
    { name: 'replayHash', type: 'bytes32' },
  ],
} as const;

const ZERO_REPLAY_HASH = `0x${'00'.repeat(32)}`;

// ── Types ───────────────────────────────────────────────────────────────

export interface SkillResultArgs {
  duelId: bigint;
  winner: 1 | 2;
  replayHash: `0x${string}`;
  chainId: number;
  vaultAddress: Address;
}

export type SkillResultTypedData = TypedDataDefinition;

/** The minimum signing backend surface — injectable for tests. */
export interface SkillResultSigner {
  signTypedData(data: SkillResultTypedData): Promise<Hex>;
}

// ── Typed-data builder / digest ─────────────────────────────────────────

/**
 * Build the EIP-712 typed data for a skill-result attestation, exactly
 * matching the contract's domain and struct (read
 * CryptoDuelsVaultSkill.sol:236-249 before changing this).
 */
export function buildSkillResultTypedData(
  duelId: bigint,
  winner: 1 | 2,
  replayHash: `0x${string}`,
  chainId: number,
  vaultAddress: Address,
): SkillResultTypedData {
  // The contract reverts with InvalidReplayHash on these; failing fast off-
  // chain turns a gas-burning revert into a clear local error.
  if (replayHash.length !== 66) {
    throw new Error(`InvalidReplayHash: expected 32 bytes, got ${replayHash.length - 2}`);
  }
  if (replayHash.toLowerCase() === ZERO_REPLAY_HASH) {
    throw new Error('InvalidReplayHash: zero hash is rejected by the contract');
  }
  return {
    domain: {
      name: SKILL_RESULT_DOMAIN_NAME,
      version: SKILL_RESULT_DOMAIN_VERSION,
      chainId,
      verifyingContract: vaultAddress,
    },
    types: SKILL_RESULT_TYPES,
    primaryType: 'SkillResult',
    message: { duelId, winner, replayHash },
  } as SkillResultTypedData;
}

/**
 * The contract-equivalent digest: `keccak256("\x19\x01" || domainSeparator
 * || structHash)`. viem's hashTypedData performs exactly this encoding.
 */
export function hashSkillResultDigest(
  duelId: bigint,
  winner: 1 | 2,
  replayHash: `0x${string}`,
  chainId: number,
  vaultAddress: Address,
): Hex {
  return hashTypedData(
    buildSkillResultTypedData(duelId, winner, replayHash, chainId, vaultAddress),
  );
}

// ── Signer (DI) ─────────────────────────────────────────────────────────

/**
 * Attestation signer with an injectable signing backend. Production wires a
 * viem local account (createAttestationSigner); tests inject a fake
 * SkillResultSigner — no key material required.
 */
export class AttestationSigner {
  constructor(private readonly signer: SkillResultSigner) {}

  /** Sign the skill result; returns the 65-byte (r,s,v) attestation. */
  sign(args: SkillResultArgs): Promise<Hex> {
    return this.signer.signTypedData(
      buildSkillResultTypedData(
        args.duelId,
        args.winner,
        args.replayHash,
        args.chainId,
        args.vaultAddress,
      ),
    );
  }
}

/** Production signer: viem local account (the account's own `signTypedData` —
 * purely local, no RPC client or transport). */
export function createAttestationSigner(privateKey: Hex): AttestationSigner {
  const account = privateKeyToAccount(privateKey);
  return new AttestationSigner({
    signTypedData: (data) => account.signTypedData(data),
  });
}

/** Convenience: sign in one call with a local account. */
export async function signSkillResult(privateKey: Hex, args: SkillResultArgs): Promise<Hex> {
  return createAttestationSigner(privateKey).sign(args);
}

// ── Verification ────────────────────────────────────────────────────────

/**
 * Recover the attestation signer from a digest + signature, as the contract
 * does with `ECDSA.recover(_digest, attestation)` (viem: recoverAddress takes
 * the pre-hashed digest as `hash`). Callers compare the result against an
 * address that holds `ATTESTOR_ROLE` — this function only recovers; it never
 * checks the role.
 */
export async function verifySkillResultAttestation(
  digest: Hex,
  attestation: Hex,
): Promise<Address> {
  return recoverAddress({ hash: digest, signature: attestation });
}

// ── Optional-key gate (vrf-oracle pattern) ──────────────────────────────

/**
 * Whether `ATTESTOR_PRIVATE_KEY` configures a usable attestation signer.
 * A secp256k1 private key is 0x + 64 hex chars; rejecting a malformed key
 * here keeps it out of the crypto layer, where it would fail obscurely.
 */
export function resolveAttestorEnabled(attestorKey: string): boolean {
  return /^0x[0-9a-fA-F]{64}$/.test(attestorKey.trim());
}

/**
 * Build the attestation signer when `ATTESTOR_PRIVATE_KEY` is set; `undefined`
 * when disabled. Follows the vrf-oracle convention: deliberate absence logs
 * at debug (every dev boot), a set-but-malformed key warns — silence here is
 * what would let a configured-but-disabled attestor look live.
 */
export function createAttestationSignerIfConfigured(
  attestorKey: string,
  log: Pick<typeof logger, 'debug' | 'warn'> = logger,
): AttestationSigner | undefined {
  const key = attestorKey.trim();
  if (!resolveAttestorEnabled(key)) {
    if (key === '') {
      log.debug('settle:attestor_disabled', {
        action: 'settle:attestor_disabled',
        hint: 'Set ATTESTOR_PRIVATE_KEY to enable EIP-712 skill-result attestations (settleSkillDuel).',
      });
    } else {
      log.warn('settle:attestor_disabled', {
        action: 'settle:attestor_disabled',
        reason: 'ATTESTOR_PRIVATE_KEY is malformed (expected 0x + 64 hex chars)',
      });
    }
    return undefined;
  }
  return createAttestationSigner(key as Hex);
}
