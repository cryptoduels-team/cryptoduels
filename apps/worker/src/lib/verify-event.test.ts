import { describe, it, expect } from 'vitest';
import { encodeEventTopics, encodeAbiParameters, parseAbi, getAddress, type Hex } from 'viem';
import { verifyEvent } from './verify-event.js';

describe('verifyEvent', () => {
  const abi = parseAbi([
    'event Deposited(address indexed player, uint256 amount)',
  ]);

  // Use checksummed addresses
  const PLAYER = getAddress('0x' + 'aa'.repeat(20));
  const OTHER = getAddress('0x' + 'bb'.repeat(20));

  function makeReceipt(player: Hex, amount: bigint) {
    const topics = encodeEventTopics({
      abi,
      eventName: 'Deposited',
      args: { player },
    });
    const data = encodeAbiParameters(
      [{ name: 'amount', type: 'uint256' }],
      [amount],
    );
    return {
      logs: [
        {
          address: '0x1111111111111111111111111111111111111111' as Hex,
          topics,
          data,
        },
      ],
    };
  }

  it('returns verified event when logs match', () => {
    const result = verifyEvent({
      receipt: makeReceipt(PLAYER, 100n) as any,
      abi,
      eventName: 'Deposited',
      expectedPlayer: PLAYER,
      expectedAmount: 100n,
    });

    expect(result.status).toBe('success');
    if (result.status === 'success') {
      expect(result.data.args.player).toBeDefined();
      expect(result.data.args.amount).toBeDefined();
    }
  });

  it('returns error when event not found in receipt', () => {
    const result = verifyEvent({
      receipt: { logs: [] } as any,
      abi,
      eventName: 'Deposited',
      expectedPlayer: PLAYER,
      expectedAmount: 100n,
    });

    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.error).toContain('event missing');
    }
  });

  it('returns error when player mismatch', () => {
    const result = verifyEvent({
      receipt: makeReceipt(PLAYER, 100n) as any,
      abi,
      eventName: 'Deposited',
      expectedPlayer: OTHER,
      expectedAmount: 100n,
    });

    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.error).toContain('player mismatch');
    }
  });

  it('returns error when amount mismatch', () => {
    const result = verifyEvent({
      receipt: makeReceipt(PLAYER, 100n) as any,
      abi,
      eventName: 'Deposited',
      expectedPlayer: PLAYER,
      expectedAmount: 999n,
    });

    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.error).toContain('amount mismatch');
    }
  });

  it('preserves txHash in error for debugging', () => {
    const result = verifyEvent({
      receipt: { logs: [], transactionHash: '0xTST' } as any,
      abi,
      eventName: 'Deposited',
      expectedPlayer: PLAYER,
      expectedAmount: 100n,
    });

    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.error).toContain('0xTST');
    }
  });
});
