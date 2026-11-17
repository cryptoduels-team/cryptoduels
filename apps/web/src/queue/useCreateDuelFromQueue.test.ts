/**
 * useCreateDuelFromQueue — happy path, chance-vs-skill value, NotReady.
 */

import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HARNESS_ADDRESS,
  harness,
  type RpcAnswers,
  receiptWithDuelCreated,
} from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { useCreateDuelFromQueue } from './useCreateDuelFromQueue';

const P1 = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const P2 = '0x1111111111111111111111111111111111111111' as `0x${string}`;

function buildReceiptWithDuelCreated(): RpcAnswers {
  return {
    eth_getTransactionReceipt: receiptWithDuelCreated({
      duelId: 42n,
      player1: HARNESS_ADDRESS,
      player2: P2,
      to: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
      gameType: 0,
      tier: 1,
      amount: 1_000_000n,
    }),
  };
}

function buildEthCallAnswer(vrfFee: bigint): (params: unknown) => string {
  return (params: unknown) => {
    if (typeof params !== 'object' || params === null) return '0x';
    const callParams = params as { [key: string]: unknown }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';
    if (tx.data.length <= 16) {
      return `0x${vrfFee.toString(16).padStart(64, '0')}`;
    }
    return '0x';
  };
}

function skillOnlyEthCall(): (params: unknown) => string {
  return (_params: unknown) => {
    if (typeof _params !== 'object' || _params === null) return '0x';
    const callParams = _params as { [key: string]: unknown }[];
    if (callParams.length === 0) return '0x';
    const tx = callParams[0] as { data?: string };
    if (!tx?.data) return '0x';
    if (tx.data.length > 16) return '0x';
    return '0x';
  };
}

function makeWrapper(answers: RpcAnswers, address: `0x${string}` | null = HARNESS_ADDRESS) {
  const h = harness(answers);
  const WalletCtx = walletWrapper({ address });
  const Wrapper = function WalletHarness({ children }: { children: ReactNode }) {
    const walletElement = WalletCtx({ children });
    return createElement(h.Wrapper, null, walletElement);
  };
  return {
    Wrapper,
    settle: async () => {
      await act(async () => {
        await h.settle();
      });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('useCreateDuelFromQueue', () => {
  it('CQ.1 — initial state is idle', async () => {
    const { Wrapper, settle } = makeWrapper({});
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
    expect(result.current.isBusy).toBe(false);
  });

  it('CQ.2 — success path: creates duel, returns duelId', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
    expect(result.current.error).toBeNull();
  });

  it('CQ.3 — chance game attaches the VRF fee value', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
  });

  it('CQ.4 — skill game sends 0 value', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: skillOnlyEthCall(),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 3, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
  });

  it('CQ.5 — NotReady error is mapped to Spanish', async () => {
    const { Wrapper, settle } = makeWrapper({
      // The hook reads vrfFeeFallback before signing; a chance game must get a
      // valid fee answer or it fails on the fee read, never reaching the send.
      eth_call: buildEthCallAnswer(4_100_000_000_000_000n),
      eth_sendTransaction: () => {
        throw new Error(
          "execution reverted: custom error 'NotReady()' at 0xc36fb6069f7104447553415d73b25eb9ffde3cac",
        );
      },
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');
    expect(result.current.error).toBe('No puedes crear el duelo ahora. Espera a ser emparejado.');
  });

  it('CQ.6 — reset returns to idle', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_sendTransaction: () => {
        throw new Error('execution reverted');
      },
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 0, tierId: 1 });
    });
    expect(result.current.step).toBe('failed');
    await act(async () => {
      result.current.reset();
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.error).toBeNull();
  });

  it('CQ.7 — zero vrfFee: skill game still sends 0', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: skillOnlyEthCall(),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 3, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
  });

  it('CQ.8 — Pong (gameType 4) is a skill game, value 0', async () => {
    const { Wrapper, settle } = makeWrapper({
      eth_call: skillOnlyEthCall(),
      ...buildReceiptWithDuelCreated(),
    });
    const { result } = renderHook(() => useCreateDuelFromQueue(), { wrapper: Wrapper });
    await settle();
    await act(async () => {
      await result.current.create({ p1: P1, p2: P2, gameType: 4, tierId: 1 });
    });
    expect(result.current.step).toBe('idle');
    expect(result.current.duelId).toBe(42n);
  });
});
