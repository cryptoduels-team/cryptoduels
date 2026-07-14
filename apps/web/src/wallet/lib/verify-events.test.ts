import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PublicClient, Hash, TransactionReceipt, Log, Address } from 'viem';
import { verifyApprovalEvent, verifyDepositEvent } from './verify-events';

// ---------------------------------------------------------------------------
// Mock helpers — build minimal receipt/log shapes that viem's parseEventLogs
// would produce. We mock viem's parseEventLogs directly.
// ---------------------------------------------------------------------------

const mockParseEventLogs = vi.fn();

vi.mock('viem', () => ({
  parseEventLogs: (...args: unknown[]) => mockParseEventLogs(...args),
  isAddressEqual: (a: string, b: string) => a.toLowerCase() === b.toLowerCase(),
  erc20Abi: [],
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0xvault000000000000000000000000000000000000',
  USDC_ADDRESS: '0xusdc0000000000000000000000000000000000000',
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
const FAKE_CONTRACT = '0xfake0000000000000000000000000000000000000' as const;
const USDC_ADDR = '0xusdc0000000000000000000000000000000000000' as const;
const VAULT_ADDR = '0xvault000000000000000000000000000000000000' as const;

function makeMockClient(receiptOverrides: Partial<TransactionReceipt> = {}): PublicClient {
  return {
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: 'success',
      logs: [],
      ...receiptOverrides,
    } as unknown as TransactionReceipt),
  } as unknown as PublicClient;
}

function makeLog(address: Address, eventName: string, args: Record<string, unknown>): Log<bigint, number, false> {
  return {
    address,
    topics: [],
    data: '0x',
    blockNumber: 0n,
    transactionHash: TX_HASH,
    transactionIndex: 0,
    blockHash: ('0x' + '0'.repeat(64)) as Hash,
    logIndex: 0,
    removed: false,
    eventName,
    args,
  } as Log<bigint, number, false>;
}

function makeApprovalLog(owner: string, spender: string, value: bigint) {
  return { eventName: 'Approval', args: { owner, spender, value } };
}

function makeDepositLog(player: string, amount: bigint) {
  return { eventName: 'Deposited', args: { player, amount } };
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
      makeApprovalLog(PLAYER, VAULT_ADDR, AMOUNT),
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
      makeApprovalLog(PLAYER, VAULT_ADDR, 999_999n),
    ]);

    await expect(
      verifyApprovalEvent(makeMockClient(), TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/Approval mismatch/);
  });

  it('VE.7: filters receipt logs by USDC address before parsing', async () => {
    const usdcLog = makeLog(USDC_ADDR, 'Approval', { owner: PLAYER, spender: VAULT_ADDR, value: AMOUNT });
    const fakeLog = makeLog(FAKE_CONTRACT, 'Approval', { owner: PLAYER, spender: VAULT_ADDR, value: AMOUNT });
    const client = makeMockClient({ logs: [fakeLog, usdcLog] });
    mockParseEventLogs.mockReturnValue([
      makeApprovalLog(PLAYER, VAULT_ADDR, AMOUNT),
    ]);

    await verifyApprovalEvent(client, TX_HASH, AMOUNT, PLAYER);

    const parseArgs = mockParseEventLogs.mock.calls[0][0];
    const logsPassed = (parseArgs as { logs: Log[] }).logs;
    expect(logsPassed.every((l) => l.address === USDC_ADDR)).toBe(true);
    expect(logsPassed).toHaveLength(1);
  });

  it('VE.8: throws "tx reverted" when receipt status is not success', async () => {
    const client = makeMockClient({ status: 'reverted' } as unknown as Partial<TransactionReceipt>);

    await expect(
      verifyApprovalEvent(client, TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/tx reverted/i);
  });

  it('VE.9: passes timeout to waitForTransactionReceipt', async () => {
    const mockWait = vi.fn().mockResolvedValue({ status: 'success', logs: [] } as unknown as TransactionReceipt);
    const client = { waitForTransactionReceipt: mockWait } as unknown as PublicClient;
    mockParseEventLogs.mockReturnValue([
      makeApprovalLog(PLAYER, VAULT_ADDR, AMOUNT),
    ]);

    await verifyApprovalEvent(client, TX_HASH, AMOUNT, PLAYER);

    expect(mockWait).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: expect.any(Number) }),
    );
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

  it('VE.10: filters receipt logs by Vault address before parsing', async () => {
    const vaultLog = makeLog(VAULT_ADDR, 'Deposited', { player: PLAYER, amount: AMOUNT });
    const fakeLog = makeLog(FAKE_CONTRACT, 'Deposited', { player: PLAYER, amount: AMOUNT });
    const client = makeMockClient({ logs: [fakeLog, vaultLog] });
    mockParseEventLogs.mockReturnValue([
      makeDepositLog(PLAYER, AMOUNT),
    ]);

    await verifyDepositEvent(client, TX_HASH, AMOUNT, PLAYER);

    const parseArgs = mockParseEventLogs.mock.calls[0][0];
    const logsPassed = (parseArgs as { logs: Log[] }).logs;
    expect(logsPassed.every((l) => l.address === VAULT_ADDR)).toBe(true);
    expect(logsPassed).toHaveLength(1);
  });

  it('VE.11: throws "tx reverted" when receipt status is not success', async () => {
    const client = makeMockClient({ status: 'reverted' } as unknown as Partial<TransactionReceipt>);

    await expect(
      verifyDepositEvent(client, TX_HASH, AMOUNT, PLAYER),
    ).rejects.toThrow(/tx reverted/i);
  });

  it('VE.12: passes timeout to waitForTransactionReceipt', async () => {
    const mockWait = vi.fn().mockResolvedValue({ status: 'success', logs: [] } as unknown as TransactionReceipt);
    const client = { waitForTransactionReceipt: mockWait } as unknown as PublicClient;
    mockParseEventLogs.mockReturnValue([
      makeDepositLog(PLAYER, AMOUNT),
    ]);

    await verifyDepositEvent(client, TX_HASH, AMOUNT, PLAYER);

    expect(mockWait).toHaveBeenCalledWith(
      expect.objectContaining({ timeout: expect.any(Number) }),
    );
  });
});
