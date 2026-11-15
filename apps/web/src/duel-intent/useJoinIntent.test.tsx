/**
 * `useJoinIntent` — the orchestration that turns a button press into a sent
 * transaction and a decoded duel.
 *
 * Every case runs against a real wagmi provider and real viem: the chain answers
 * from a scripted JSON-RPC endpoint (`@/test/wagmi-harness`). What a test asserts is
 * what left the browser — the transaction payload and the state the player sees —
 * not whether a particular function was called.
 */
import { act, renderHook } from '@testing-library/react';
import type { TransactionReceipt } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { useJoinIntent } from '@/duel-intent/useJoinIntent';
import { TestProviders } from '@/test/render-utils';
import {
  HARNESS_ADDRESS,
  harness,
  receiptWithDuelCreated,
  receiptWithoutEvents,
  type SentTransaction,
  sent,
} from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';

const ADDRESS = HARNESS_ADDRESS;
const OPPONENT = '0x1111111111111111111111111111111111111111' as const;
const INTENT_ID = 7n;
const VRF_FEE = 50_000_000_000_000_000n;

/** `vrfFeeFallback` as a 32-byte word. */
function uintWord(value: bigint): string {
  return `0x${value.toString(16).padStart(64, '0')}`;
}

const CHANCE_INTENT = {
  player1: OPPONENT,
  amount: 1_000_000n,
  expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
  tier: 1,
  gameType: 0, // CoinFlip — chance game
  open: true,
};

const SKILL_INTENT = { ...CHANCE_INTENT, gameType: 3 }; // Chess — skill game

function duelReceipt(): TransactionReceipt {
  return receiptWithDuelCreated({
    duelId: 99n,
    player1: ADDRESS,
    player2: OPPONENT,
    to: VAULT_ADDRESS,
  });
}

type Options = {
  /** Answer to `vrfFeeFallback`; a function receives the 1-based call index. */
  fee?: bigint | ((call: number) => bigint | Error);
  receipt?: TransactionReceipt;
  /** Throw from the send to model a revert. */
  sendFails?: string;
  connected?: boolean;
};

/**
 * Render the hook against the harness.
 *
 * Returns the rendered hook plus `settle()`: the account connects in an effect, and
 * the write path reads the connection at call time, so a test waits for it.
 */
async function renderJoin(options: Options = {}) {
  const { fee = VRF_FEE, receipt = duelReceipt(), sendFails, connected = true } = options;

  let call = 0;
  const ethCall = () => {
    call += 1;
    if (typeof fee === 'function') {
      const answer = fee(call);
      if (answer instanceof Error) throw answer;
      return uintWord(answer);
    }
    return uintWord(fee);
  };

  const config = harness({
    eth_call: ethCall,
    eth_getTransactionReceipt: receipt,
    ...(sendFails
      ? {
          eth_sendTransaction: () => {
            throw new Error(`execution reverted: ${sendFails}`);
          },
        }
      : {}),
  });

  const Wallet = walletWrapper({
    address: connected ? ADDRESS : undefined,
    isConnected: connected,
  });

  const utils = renderHook(
    () => useJoinIntent(INTENT_ID, options.fee === undefined ? VRF_FEE : VRF_FEE),
    {
      wrapper: ({ children }) => (
        <TestProviders>
          <config.Wrapper>
            <Wallet>{children}</Wallet>
          </config.Wrapper>
        </TestProviders>
      ),
    },
  );

  await act(async () => {
    await config.settle(config.config);
  });

  return { ...utils, harness: config };
}

/** The value the chain was asked to transfer, normalised from the wire encoding. */
function sentValue(txs: readonly SentTransaction[]): bigint | undefined {
  const value = txs[0]?.value;
  return value === undefined ? undefined : BigInt(value);
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useJoinIntent', () => {
  it('initial state is idle', async () => {
    const { result } = await renderJoin();

    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBeUndefined();
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
  });

  it('success path: opens with the duel id decoded from the real DuelCreated log', async () => {
    const { result } = await renderJoin();

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    expect(result.current.step).toBe('open');
    expect(result.current.duelId).toBe(99n);
    expect(result.current.error).toBeNull();
    expect(sent()).toHaveLength(1);
    expect(sent()[0]?.to).toBe(VAULT_ADDRESS);
  });

  it('chance game sends the VRF fee as value', async () => {
    const { result } = await renderJoin();

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    expect(sentValue(sent())).toBe(VRF_FEE);
  });

  it('skill game sends value 0', async () => {
    const { result } = await renderJoin();

    await act(async () => {
      await result.current.join(SKILL_INTENT);
    });

    expect(sentValue(sent())).toBe(0n);
  });

  it('refuses a chance join when no fee was read', async () => {
    const Wallet = walletWrapper({ address: ADDRESS, isConnected: true });
    const config = harness({
      eth_call: uintWord(VRF_FEE),
      eth_getTransactionReceipt: duelReceipt(),
    });
    const { result } = renderHook(() => useJoinIntent(INTENT_ID, undefined), {
      wrapper: ({ children }) => (
        <TestProviders>
          <config.Wrapper>
            <Wallet>{children}</Wallet>
          </config.Wrapper>
        </TestProviders>
      ),
    });
    await act(async () => {
      await config.settle(config.config);
    });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    // Sending 0 reverts on chain and guessing overpays: refuse instead.
    expect(sent()).toHaveLength(0);
    expect(result.current.error).toMatch(/comisión/i);
  });

  it('refuses to sign when the fee cannot be re-read', async () => {
    const { result } = await renderJoin({
      fee: () => new Error('rpc down'),
    });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    // Falling back to the fee on screen would underpay if governance moved the price,
    // and the shortfall lands on the keeper, not on the player who agreed to pay.
    expect(sent()).toHaveLength(0);
    expect(result.current.error).toMatch(/comisión/i);
  });

  it('sends the fee read at signing time, not the one displayed', async () => {
    const { result } = await renderJoin({
      fee: (call) => (call === 1 ? 20_000_000_000_000_000n : VRF_FEE),
    });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    expect(sentValue(sent())).toBe(20_000_000_000_000_000n);
  });

  describe('reverts map to a message the player can act on', () => {
    it.each([
      ['CannotJoinOwnIntent()', 'No puedes unirte a tu propio intent.'],
      ['IntentExpired()', 'Este intent ya expiró.'],
      ['IntentNotOpen()', 'Este intent ya no está abierto.'],
      [
        'InsufficientBalance(address,uint256,uint256)',
        'No tienes saldo suficiente. Deposita USDC primero.',
      ],
      [
        'VrfFeeRequired()',
        'Falta la comisión de VRF. Asegúrate de que tu wallet envía RON con la transacción.',
      ],
      [
        'RonNotAcceptedForSkillGames()',
        'Los juegos de habilidad no aceptan RON. Intenta de nuevo sin RON.',
      ],
    ])('%s', async (revert, message) => {
      const { result } = await renderJoin({ sendFails: revert });

      await act(async () => {
        await result.current.join(CHANCE_INTENT);
      });

      expect(result.current.step).toBe('failed');
      expect(result.current.error).toBe(message);
    });
  });

  it('a rejected signature reads as a cancellation', async () => {
    const { result } = await renderJoin({ sendFails: 'User rejected the request' });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('Transacción cancelada.');
  });

  it('a receipt without DuelCreated fails instead of inventing a duel', async () => {
    const { result } = await renderJoin({ receipt: receiptWithoutEvents(VAULT_ADDRESS) });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toMatch(/resultado/i);
    expect(result.current.duelId).toBeUndefined();
  });

  it('no wallet: refuses without touching the chain', async () => {
    const { result } = await renderJoin({ connected: false });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });

    expect(result.current.step).toBe('failed');
    expect(result.current.error).toContain('Billetera no conectada');
    expect(sent()).toHaveLength(0);
  });

  describe('pre-conditions refuse before spending gas', () => {
    it('own intent', async () => {
      const { result } = await renderJoin();

      await act(async () => {
        await result.current.join({ ...CHANCE_INTENT, player1: ADDRESS });
      });

      expect(result.current.step).toBe('failed');
      expect(result.current.error).toBe('No puedes unirte a tu propio intent.');
      expect(sent()).toHaveLength(0);
    });

    it('expired intent', async () => {
      const { result } = await renderJoin();

      await act(async () => {
        await result.current.join({
          ...CHANCE_INTENT,
          expiresAt: BigInt(Math.floor(Date.now() / 1000)) - 10n,
        });
      });

      expect(result.current.step).toBe('failed');
      expect(result.current.error).toBe('Este intent ya expiró.');
      expect(sent()).toHaveLength(0);
    });

    it('not open intent', async () => {
      const { result } = await renderJoin();

      await act(async () => {
        await result.current.join({ ...CHANCE_INTENT, open: false });
      });

      expect(result.current.step).toBe('failed');
      expect(result.current.error).toBe('Este intent ya no está abierto.');
      expect(sent()).toHaveLength(0);
    });
  });

  it('reset returns to idle', async () => {
    const { result } = await renderJoin({ sendFails: 'IntentExpired()' });

    await act(async () => {
      await result.current.join(CHANCE_INTENT);
    });
    expect(result.current.step).toBe('failed');

    act(() => {
      result.current.reset();
    });

    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('a second join while one is in flight does not send twice', async () => {
    const { result } = await renderJoin();

    await act(async () => {
      // Both start from the same render, before the first one settles.
      await Promise.all([result.current.join(CHANCE_INTENT), result.current.join(CHANCE_INTENT)]);
    });

    expect(sent()).toHaveLength(1);
  });
});
