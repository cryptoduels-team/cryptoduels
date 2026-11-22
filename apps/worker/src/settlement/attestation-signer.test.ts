/**
 * Contract-equivalence tests for the EIP-712 skill-result attestation signer
 * (odd/tasks/permissionless-settlement.md, T1).
 *
 * The on-chain source of truth is `settleSkillDuel` in
 * contracts/contracts/CryptoDuelsVaultSkill.sol (lines 39-45 and 224-271),
 * which rebuilds the digest as:
 *
 *   domainSeparator = keccak256(abi.encode(DOMAIN_TYPE_HASH,
 *       keccak256("CryptoDuels"), keccak256("1"), chainId, vaultAddress))
 *   structHash      = keccak256(abi.encode(SKILL_RESULT_TYPE_HASH,
 *       duelId, winner, replayHash))
 *   digest          = keccak256("\x19\x01" || domainSeparator || structHash)
 *
 * These tests recompute that digest by hand (encodeAbiParameters mirrors
 * abi.encode) with the exact typehash strings hardcoded from the contract
 * source, and prove that viem's signTypedData / hashTypedData roundtrip over
 * `buildSkillResultTypedData` produces the same digest for a known test
 * private key. The fixture key is Hardhat account #0 — public by design,
 * never a production key.
 */

import {
  concatHex,
  encodeAbiParameters,
  getAddress,
  type Hex,
  keccak256,
  recoverTypedDataAddress,
  toHex,
} from 'viem';
import { privateKeyToAddress } from 'viem/accounts';
import { describe, expect, it, vi } from 'vitest';
import {
  AttestationSigner,
  buildSkillResultTypedData,
  createAttestationSignerIfConfigured,
  hashSkillResultDigest,
  resolveAttestorEnabled,
  type SkillResultArgs,
  type SkillResultSigner,
  signSkillResult,
  verifySkillResultAttestation,
} from './attestation-signer.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// ── Fixture constants ──────────────────────────────────────────────────
// Exact strings from CryptoDuelsVaultSkill.sol:39-45 (read-only).
const DOMAIN_TYPE_STRING =
  'EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)';
const SKILL_RESULT_TYPE_STRING = 'SkillResult(uint256 duelId,uint8 winner,bytes32 replayHash)';
const DOMAIN_NAME = 'CryptoDuels';
const DOMAIN_VERSION = '1';

// Known test private key (Hardhat account #0).
const TEST_PRIVATE_KEY =
  '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80' as Hex;
const EXPECTED_SIGNER_ADDRESS = '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266';

const DUEL_ID = 424_242n;
const WINNER = 1 as const;
const REPLAY_HASH = keccak256(toHex('replay-of-duel-424242')) as `0x${string}`;
const CHAIN_ID = 202_001;
const VAULT_ADDRESS = getAddress(`0x${'ab'.repeat(20)}`);

const ARGS: SkillResultArgs = {
  duelId: DUEL_ID,
  winner: WINNER,
  replayHash: REPLAY_HASH,
  chainId: CHAIN_ID,
  vaultAddress: VAULT_ADDRESS,
};

/**
 * The contract's digest, recomputed byte-for-byte:
 * keccak256("\x19\x01" || domainSeparator || structHash), where the
 * separators are abi.encode'd with the contract's precomputed typehash
 * constants (here derived from the same source strings).
 */
function contractDigest(replayHash: `0x${string}`): Hex {
  const domainSeparator = keccak256(
    encodeAbiParameters(
      [
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'bytes32' },
        { type: 'uint256' },
        { type: 'address' },
      ],
      [
        keccak256(toHex(DOMAIN_TYPE_STRING)),
        keccak256(toHex(DOMAIN_NAME)),
        keccak256(toHex(DOMAIN_VERSION)),
        BigInt(CHAIN_ID),
        VAULT_ADDRESS,
      ],
    ),
  );
  const structHash = keccak256(
    encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'uint256' }, { type: 'uint8' }, { type: 'bytes32' }],
      [keccak256(toHex(SKILL_RESULT_TYPE_STRING)), DUEL_ID, WINNER, replayHash],
    ),
  );
  return keccak256(concatHex(['0x1901', domainSeparator, structHash]));
}

describe('buildSkillResultTypedData — contract-equivalent digest', () => {
  it('digest from viem hashTypedData equals the contract digest recomputed by hand', () => {
    const digest = hashSkillResultDigest(DUEL_ID, WINNER, REPLAY_HASH, CHAIN_ID, VAULT_ADDRESS);
    expect(digest).toBe(contractDigest(REPLAY_HASH));
  });

  it('digest differs per chainId (the contract binds block.chainid)', () => {
    const otherChain = hashSkillResultDigest(
      DUEL_ID,
      WINNER,
      REPLAY_HASH,
      CHAIN_ID + 1,
      VAULT_ADDRESS,
    );
    expect(otherChain).not.toBe(
      hashSkillResultDigest(DUEL_ID, WINNER, REPLAY_HASH, CHAIN_ID, VAULT_ADDRESS),
    );
  });

  it('digest differs per vaultAddress (the contract binds address(this))', () => {
    const otherVault = hashSkillResultDigest(
      DUEL_ID,
      WINNER,
      REPLAY_HASH,
      CHAIN_ID,
      getAddress(`0x${'cd'.repeat(20)}`),
    );
    expect(otherVault).not.toBe(
      hashSkillResultDigest(DUEL_ID, WINNER, REPLAY_HASH, CHAIN_ID, VAULT_ADDRESS),
    );
  });

  it('rejects a zero replayHash like the contract (InvalidReplayHash)', () => {
    expect(() =>
      hashSkillResultDigest(DUEL_ID, WINNER, `0x${'00'.repeat(32)}`, CHAIN_ID, VAULT_ADDRESS),
    ).toThrow(/InvalidReplayHash/);
  });
});

describe('signSkillResult / verifySkillResultAttestation — roundtrip', () => {
  it('signs with the fixture key and recovers the fixture address from the digest', async () => {
    const signature = await signSkillResult(TEST_PRIVATE_KEY, ARGS);
    const digest = hashSkillResultDigest(DUEL_ID, WINNER, REPLAY_HASH, CHAIN_ID, VAULT_ADDRESS);
    expect(await verifySkillResultAttestation(digest, signature)).toBe(EXPECTED_SIGNER_ADDRESS);
    expect(privateKeyToAddress(TEST_PRIVATE_KEY)).toBe(EXPECTED_SIGNER_ADDRESS);
  });

  it('matches a full viem signTypedData + recoverTypedDataAddress roundtrip', async () => {
    const signature = await signSkillResult(TEST_PRIVATE_KEY, ARGS);
    const typedData = buildSkillResultTypedData(
      DUEL_ID,
      WINNER,
      REPLAY_HASH,
      CHAIN_ID,
      VAULT_ADDRESS,
    );
    const recovered = await recoverTypedDataAddress({
      ...typedData,
      signature,
    });
    expect(recovered).toBe(EXPECTED_SIGNER_ADDRESS);
  });

  it('break-by-hand: flipping a replayHash byte changes the recovered address', async () => {
    const signature = await signSkillResult(TEST_PRIVATE_KEY, ARGS);
    const original = await verifySkillResultAttestation(
      hashSkillResultDigest(DUEL_ID, WINNER, REPLAY_HASH, CHAIN_ID, VAULT_ADDRESS),
      signature,
    );
    const flippedFirstByte = (Number(REPLAY_HASH.slice(2, 4)) ^ 0xff).toString(16).padStart(2, '0');
    const tamperedDigest = hashSkillResultDigest(
      DUEL_ID,
      WINNER,
      `0x${flippedFirstByte}${REPLAY_HASH.slice(4)}` as `0x${string}`,
      CHAIN_ID,
      VAULT_ADDRESS,
    );
    const tampered = await verifySkillResultAttestation(tamperedDigest, signature);
    expect(tampered).not.toBe(original);
  });
});

describe('AttestationSigner — injectable signing backend (DI)', () => {
  class FakeSigner implements SkillResultSigner {
    readonly signed: unknown[] = [];
    constructor(private readonly signature: Hex) {}
    signTypedData(data: unknown): Promise<Hex> {
      this.signed.push(data);
      return Promise.resolve(this.signature);
    }
  }

  it('delegates to the injected signer exactly once with the typed data', async () => {
    const fake = new FakeSigner('0xdeadbeef' as Hex);
    const signer = new AttestationSigner(fake);
    const result = await signer.sign(ARGS);
    expect(result).toBe('0xdeadbeef');
    expect(fake.signed).toHaveLength(1);
    expect(fake.signed[0]).toEqual(
      buildSkillResultTypedData(DUEL_ID, WINNER, REPLAY_HASH, CHAIN_ID, VAULT_ADDRESS),
    );
  });
});

describe('createAttestationSignerIfConfigured — vrf-oracle-style optional key', () => {
  it('resolveAttestorEnabled: empty, malformed, and valid keys', () => {
    expect(resolveAttestorEnabled('')).toBe(false);
    expect(resolveAttestorEnabled('   ')).toBe(false);
    expect(resolveAttestorEnabled('0x1234')).toBe(false);
    expect(resolveAttestorEnabled(`0x${'e'.repeat(64)}`)).toBe(true);
  });

  it('empty key → undefined + settle:attestor_disabled logged (deliberate, debug)', async () => {
    const { logger } = await import('../logger.js');
    expect(createAttestationSignerIfConfigured('')).toBeUndefined();
    expect(logger.debug).toHaveBeenCalledWith(
      'settle:attestor_disabled',
      expect.objectContaining({ action: 'settle:attestor_disabled' }),
    );
  });

  it('malformed key → undefined + settle:attestor_disabled logged (warn)', async () => {
    const { logger } = await import('../logger.js');
    expect(createAttestationSignerIfConfigured('0x1234')).toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      'settle:attestor_disabled',
      expect.objectContaining({ action: 'settle:attestor_disabled' }),
    );
  });

  it('valid key → a working signer', async () => {
    const signer = createAttestationSignerIfConfigured(`0x${'e'.repeat(64)}`);
    expect(signer).toBeDefined();
    const signature = await signer!.sign(ARGS);
    expect(signature.startsWith('0x')).toBe(true);
    expect(signature.length).toBe(132); // 65-byte signature
  });
});
