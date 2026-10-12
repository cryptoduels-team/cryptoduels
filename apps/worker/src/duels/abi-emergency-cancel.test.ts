/**
 * Punto 2 - vaultAbi must include EmergencyCancelTooEarly custom error
 * so viem can decode it in production.
 *
 * Bug: vaultAbi has NO errors section. viem cannot decode
 * EmergencyCancelTooEarly(uint256) (selector 0xb0390e08) so
 * duel-operator.ts:214 string-match message.includes('EmergencyCancelTooEarly')
 * FAILS in production (undecoded error message contains only the selector).
 *
 * T5: vaultAbi contains EmergencyCancelTooEarly and the full set of
 *     vault custom errors via viem getAbiItem.
 * T6: decodeErrorResult against 0xb0390e08 decodes to EmergencyCancelTooEarly,
 *     and emergencyCancel maps it to { status: 'too_early' }.
 *     Replaces the fake 'reverted: EmergencyCancelTooEarly' fixture.
 */

import { decodeErrorResult, encodeAbiParameters, getAbiItem } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { vaultAbi } from '../operator/abi.js';

// ── T5 - vaultAbi contains all required custom errors ─────────────────

describe('T5 - vaultAbi contains EmergencyCancelTooEarly and full error set', () => {
  const REQUIRED_ERRORS = [
    'ZeroAmount',
    'InsufficientBalance',
    'PlayerInDuel',
    'DuelNotActive',
    'TierNotActive',
    'CancelTooEarly',
    'NotDuelParticipant',
    'EmergencyCancelTooEarly',
    'SelfDuel',
    'InvalidWinner',
    'NotSkillGame',
    'InvalidReplayHash',
    // New fallback errors
    'FallbackTooEarly',
    'FallbackNotForSkillGames',
    'AlreadyAnnounced',
    'FallbackNotAnnounced',
    'FallbackRevealNotReady',
    'FallbackBlockhashExpired',
  ] as const;

  for (const errorName of REQUIRED_ERRORS) {
    it(`T5 - vaultAbi contains ${errorName}`, () => {
      // getAbiItem returns undefined when the ABI item is missing.
      // Currently vaultAbi has NO errors section, so all of these return undefined.
      // After fix: vaultAbi must include all error definitions.
      const item = getAbiItem({
        abi: vaultAbi as never,
        name: errorName as never,
      });
      expect(item).toBeDefined();
      expect((item as { type: string }).type).toBe('error');
    });
  }

  it('T5 - EmergencyCancelTooEarly has uint256 duelId parameter', () => {
    const item = getAbiItem({
      abi: vaultAbi as never,
      name: 'EmergencyCancelTooEarly' as never,
    });
    expect(item).toBeDefined();
    const inputs = (item as { inputs: Array<{ name: string; type: string }> }).inputs;
    expect(inputs).toHaveLength(1);
    expect(inputs[0].name).toBe('duelId');
    expect(inputs[0].type).toBe('uint256');
  });
});

// ── T6 - realistic error decoding replaces fake fixture ───────────────

describe('T6 - EmergencyCancelTooEarly decoded from selector 0xb0390e08', () => {
  it('T6a - decodeErrorResult decodes 0xb0390e08 as EmergencyCancelTooEarly', () => {
    const errorAbiItem = {
      name: 'EmergencyCancelTooEarly',
      type: 'error' as const,
      inputs: [{ name: 'duelId', type: 'uint256' }],
    };

    const duelId = 42n;
    const encodedArgs = encodeAbiParameters([{ type: 'uint256' }], [duelId]);
    // 4-byte selector for EmergencyCancelTooEarly(uint256) = 0xb0390e08
    const selector = '0xb0390e08';
    const fullData = `${selector}${encodedArgs.slice(2)}` as `0x${string}`;

    const decoded = decodeErrorResult({
      abi: [errorAbiItem],
      data: fullData,
    });

    expect(decoded.errorName).toBe('EmergencyCancelTooEarly');
    expect(decoded.args).toEqual([42n]);
  });

  it('T6b - vaultAbi decodes the same selector (proves ABI completeness)', () => {
    // After fix, vaultAbi should contain the error definition and be able
    // to decode the selector. Currently vaultAbi has no errors, so this
    // decode will fail (RED).
    const encodedArgs = encodeAbiParameters([{ type: 'uint256' }], [99n]);
    const fullData = `0xb0390e08${encodedArgs.slice(2)}` as `0x${string}`;

    // This will throw because vaultAbi has no error definitions (RED phase)
    const decoded = decodeErrorResult({
      abi: vaultAbi as never,
      data: fullData,
    });

    expect(decoded.errorName).toBe('EmergencyCancelTooEarly');
    expect(decoded.args).toEqual([99n]);
  });

  it('T6c - emergencyCancel maps decoded EmergencyCancelTooEarly to too_early', async () => {
    // This test constructs the error the way viem produces it in production:
    // simulateContract throws a ContractFunctionExecutionError containing
    // the decoded error name. When vaultAbi has the error definition, viem
    // includes 'EmergencyCancelTooEarly' in the error message string.
    //
    // The current code (message.includes('EmergencyCancelTooEarly')) WORKS
    // only when the ABI decodes the error. Without the ABI, viem produces
    // a raw hex message that does NOT contain the string.
    //
    // This test proves the decoded form maps to { status: 'too_early' }.

    const decodedMessage = 'execution reverted: EmergencyCancelTooEarly (0xb0390e08)';

    const publicClient = {
      getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
      readContract: vi.fn().mockResolvedValue(100_000_000_000_000n),
      simulateContract: vi.fn().mockRejectedValue(new Error(decodedMessage)),
      waitForTransactionReceipt: vi.fn(),
    };
    const walletClient = {
      account: { address: `0x${'aa'.repeat(20)}` as `0x${string}` },
      writeContract: vi.fn(),
    };
    const nonceQueue = {
      enqueue: vi.fn(async (_key: string, fn: (n: number) => Promise<unknown>) => fn(42)),
    };
    const cfg = {
      vaultAddress: `0x${'33'.repeat(20)}`,
      vrfAddress: `0x${'44'.repeat(20)}`,
      testnetVrfAddress: '',
      vrfAutoFulfillQa: false,
      chainId: 2020,
      roninRpcUrl: 'https://rpc.example.com',
    };

    // Import emergencyCancel directly (not via DuelCreator) to test the seam
    const { emergencyCancel } = await import('./duel-operator.js');

    const result = await emergencyCancel(
      {
        publicClient: publicClient as never,
        walletClient: walletClient as never,
        nonceQueue: nonceQueue as never,
        cfg: cfg as never,
        account: walletClient.account as never,
      },
      42n,
    );

    expect(result).toEqual({ status: 'too_early' });
  });
});

// ── New fallback functions ──────────────────────────────────────────

describe('New fallback functions in vaultAbi', () => {
  it('vaultAbi contains announceFallback(uint256)', () => {
    const item = getAbiItem({
      abi: vaultAbi as never,
      name: 'announceFallback' as never,
    });
    expect(item).toBeDefined();
    expect((item as { type: string }).type).toBe('function');
    const inputs = (item as { inputs: Array<{ type: string }> }).inputs;
    expect(inputs).toHaveLength(1);
    expect(inputs[0].type).toBe('uint256');
  });

  it('vaultAbi contains executeFallback(uint256)', () => {
    const item = getAbiItem({
      abi: vaultAbi as never,
      name: 'executeFallback' as never,
    });
    expect(item).toBeDefined();
    expect((item as { type: string }).type).toBe('function');
    const inputs = (item as { inputs: Array<{ type: string }> }).inputs;
    expect(inputs).toHaveLength(1);
    expect(inputs[0].type).toBe('uint256');
  });

  it('vaultAbi contains fallbackRevealAt(uint256) view getter', () => {
    const item = getAbiItem({
      abi: vaultAbi as never,
      name: 'fallbackRevealAt' as never,
    });
    expect(item).toBeDefined();
    expect((item as { type: string }).type).toBe('function');
    const outputs = (item as { outputs: Array<{ type: string }> }).outputs;
    expect(outputs).toHaveLength(1);
    expect(outputs[0].type).toBe('uint256');
  });

  it('vaultAbi does NOT contain removed resolveFallback', () => {
    const item = getAbiItem({
      abi: vaultAbi as never,
      name: 'resolveFallback' as never,
    });
    // Should be undefined — the old single-step function was removed
    expect(item).toBeUndefined();
  });
});
