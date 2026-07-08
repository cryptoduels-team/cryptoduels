import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PublicClient, Hash, TransactionReceipt, Log } from 'viem';
import { verifyApprovalEvent, verifyDepositEvent } from './verify-events';

// ---------------------------------------------------------------------------
// Mock helpers — build minimal receipt/log shapes that viem's parseEventLogs
// would produce. We mock viem's parseEventLogs directly.
// ---------------------------------------------------------------------------

const mockParseEventLogs = vi.fn();

vi.mock('viem', () => ({
  parseEventLogs: (...args: unknown[]) => mockParseEventLogs(...args),
  erc20Abi: [],
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0xvault000000000000000000000000000000000000' as const,
}));

vi.mock('@/contracts/vault-abi', () => ({
  vaultAbi: [],
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const PLAYER = '0xplayer000000000000000000000000000000000000' as const;
const TX_HASH = '0x' + 'a'.repeat(64) as Hash;
const AMOUNT = 1_000_000n;

function makeMockClient(): PublicClient {
  return {
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ logs: [] } as unknown as TransactionReceipt),
  } as unknown as PublicClient;
}

function makeApprovalLog(owner: string, spender: string, value: bigint) {
  return {
    eventName: 'Approval',
    args: { owner, spender, value },
  };
}

function makeDepositLog(player: string, amount: bigint) {
  return {
    eventName: 'Deposited',
    args: { player, amount },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('verifyApprovalEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('VE.1: passes when Approval event found and amount matches', async () => {
    mockParseEventLogs.mockReturnValue([
      makeApprovalLog(PLAYER, '0xvault000000000000000000000000000000000000', AMOUNT),
    ]);

    await expect(
      verifyApprovalEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).resolves.toBeUndefined();
  });

  it('VE.2: throws when Approval event not found in receipt', async () => {
    mockParseEventLogs.mockReturnValue([]);

    await expect(
      verifyApprovalEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/Approval event not found/);
  });

  it('VE.3: throws when approved amount does not match expected', async () => {
    mockParseEventLogs.mockReturnValue([
      makeApprovalLog(PLAYER, '0xvault000000000000000000000000000000000000', 999_999n),
    ]);

    await expect(
      verifyApprovalEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/Approval mismatch/);
  });
});

describe('verifyDepositEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('VE.4: passes when Deposited event found and amount matches', async () => {
    mockParseEventLogs.mockReturnValue([
      makeDepositLog(PLAYER, AMOUNT),
    ]);

    await expect(
      verifyDepositEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).resolves.toBeUndefined();
  });

  it('VE.5: throws when Deposited event not found in receipt', async () => {
    mockParseEventLogs.mockReturnValue([]);

    await expect(
      verifyDepositEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/Deposited event not found/);
  });

  it('VE.6: throws when deposited amount does not match expected', async () => {
    mockParseEventLogs.mockReturnValue([
      makeDepositLog(PLAYER, 500_000n),
    ]);

    await expect(
      verifyDepositEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/Deposit amount mismatch/);
  });
});
