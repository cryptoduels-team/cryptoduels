/**
 * LiveActivityFeed — behaviour tests.
 *
 * Verifies that the feed renders on-chain DuelResolved events from the
 * wagmi event stream, caps the list at 5 entries, and shows an empty state
 * when there are no events.
 *
 * Pattern: vitest + React Testing Library (jsdom).
 * Mocks wagmi's useWatchContractEvent following the convention used in
 * apps/web/src/duels/hooks/useDuelResultVerification.test.ts.
 */

import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { useWatchContractEvent } from 'wagmi';
import { LiveActivityFeed } from './LiveActivityFeed';

vi.mock('wagmi', () => ({
  useWatchContractEvent: vi.fn(),
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0x1234567890123456789012345678901234567890' as `0x${string}`,
  CHAIN_ID: 2020,
}));

vi.mock('@/contracts/vault-abi', () =>
  vi.importActual<typeof import('@/contracts/vault-abi')>('@/contracts/vault-abi'),
);

const WINNER_1 = '0xCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC' as `0x${string}`;
const WINNER_2 = '0xDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD' as `0x${string}`;
const WINNER_3 = '0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE' as `0x${string}`;

let _txCounter = 0;

/** Helper: create a log object matching the shape wagmi passes to onLogs. */
function makeDuelResolvedLog(duelId: bigint, winner: `0x${string}`, blockNumber = 100n) {
  _txCounter++;
  return {
    args: {
      duelId,
      winner,
      seed: 123456n,
      gameType: 1,
      prize: 20_000_000n,
      fee: 400_000n,
    },
    blockNumber,
    transactionHash: `0xtx${_txCounter}`,
    logIndex: 0,
  };
}

describe('LiveActivityFeed', () => {
  let capturedOnLogs: ((logs: unknown[]) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedOnLogs = undefined;
    _txCounter = 0;

    (useWatchContractEvent as Mock).mockImplementation(
      (config: { onLogs?: (logs: unknown[]) => void }) => {
        capturedOnLogs = config.onLogs;
      },
    );
  });

  function fireEvent(logs: unknown[]): void {
    const onLogs = capturedOnLogs;
    if (onLogs) {
      act(() => {
        onLogs(logs);
      });
    }
  }

  // --- Test (a): renders recent resolved duels from the event stream ---

  it('renders resolved duels from on-chain events', () => {
    render(<LiveActivityFeed />);

    // Initially shows empty state.
    expect(screen.getByText(/Aún no hay duelos resueltos en vivo/)).toBeInTheDocument();

    fireEvent([makeDuelResolvedLog(1n, WINNER_1), makeDuelResolvedLog(2n, WINNER_2)]);

    // Empty state disappears, event rows appear.
    expect(screen.queryByText(/Aún no hay duelos resueltos en vivo/)).not.toBeInTheDocument();

    expect(screen.getByText(/Duel #2 resuelto/)).toBeInTheDocument();
    expect(screen.getByText(/Duel #1 resuelto/)).toBeInTheDocument();
    // Addresses truncated: 0xCCCC…CCCC, 0xDDDD…DDDD.
    expect(screen.getByText(/0xCCCC…CCCC/)).toBeInTheDocument();
    expect(screen.getByText(/0xDDDD…DDDD/)).toBeInTheDocument();
  });

  it('renders new entries at the top (newest first)', () => {
    render(<LiveActivityFeed />);

    fireEvent([makeDuelResolvedLog(1n, WINNER_1)]);
    fireEvent([makeDuelResolvedLog(2n, WINNER_2)]);
    fireEvent([makeDuelResolvedLog(3n, WINNER_3)]);

    // Check ordering: 3 should appear before 2, which should appear before 1.
    const rows = screen.getAllByText(/Duel #\d+ resuelto/);
    expect(rows[0]).toHaveTextContent(/#3/);
    expect(rows[1]).toHaveTextContent(/#2/);
    expect(rows[2]).toHaveTextContent(/#1/);
  });

  // --- Test (b): caps the list at 5 entries ---

  it('caps the list at 5 entries', () => {
    render(<LiveActivityFeed />);

    // Fire 7 events, each with a unique txHash.
    for (let i = 1n; i <= 7n; i++) {
      fireEvent([makeDuelResolvedLog(i, WINNER_1)]);
    }

    const rows = screen.getAllByText(/Duel #\d+ resuelto/);
    expect(rows).toHaveLength(5);
    // Should keep the 5 most recent (duel 3-7), drop 1-2.
    expect(rows[0]).toHaveTextContent(/#7/);
  });

  it('dedupes by txHash+logIndex', () => {
    render(<LiveActivityFeed />);

    const log = makeDuelResolvedLog(42n, WINNER_1);
    // The helper auto-increments txHash, so fire a second log with the SAME
    // dedupe key by recreating the exact object.
    const sameLog = { ...log };

    fireEvent([log]);
    fireEvent([sameLog]);

    const rows = screen.getAllByText(/Duel #42 resuelto/);
    expect(rows).toHaveLength(1);
  });

  // --- Test (c): empty state ---

  it('shows empty state when no events have fired', () => {
    render(<LiveActivityFeed />);

    expect(screen.getByText(/Aún no hay duelos resueltos en vivo/)).toBeInTheDocument();
  });

  it('hides empty state after first event', () => {
    render(<LiveActivityFeed />);

    expect(screen.getByText(/Aún no hay duelos resueltos en vivo/)).toBeInTheDocument();

    fireEvent([makeDuelResolvedLog(1n, WINNER_1)]);

    expect(screen.queryByText(/Aún no hay duelos resueltos en vivo/)).not.toBeInTheDocument();
  });

  // --- Test (d): malformed logs do not crash the feed ---

  it('survives a malformed log (missing args)', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<LiveActivityFeed />);

    // Fire a valid log first.
    fireEvent([makeDuelResolvedLog(1n, WINNER_1)]);
    expect(screen.getByText(/Duel #1 resuelto/)).toBeInTheDocument();

    // Fire a malformed log (args present but missing duelId → BigInt(undefined) throws).
    const malformedLog = {
      args: {
        winner: WINNER_1,
        seed: 123456n,
        gameType: 1,
        prize: 20_000_000n,
        fee: 400_000n,
      },
      blockNumber: 101n,
      transactionHash: '0xtx999',
      logIndex: 0,
    };

    // Should not throw, and should log an error from the catch block.
    fireEvent([malformedLog]);

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringMatching(/malformed log/),
      expect.any(Error),
    );

    // Previous valid entry still renders.
    expect(screen.getByText(/Duel #1 resuelto/)).toBeInTheDocument();

    errorSpy.mockRestore();
  });

  it('survives a malformed log (non-address winner)', () => {
    render(<LiveActivityFeed />);

    // Fire a valid log first.
    fireEvent([makeDuelResolvedLog(2n, WINNER_2)]);
    expect(screen.getByText(/Duel #2 resuelto/)).toBeInTheDocument();

    // Fire a log with a non-address winner.
    const badLog = makeDuelResolvedLog(99n, 'not-an-address' as `0x${string}`);

    // Should not throw.
    fireEvent([badLog]);

    // Previous valid entry still renders (bad one skipped).
    expect(screen.getByText(/Duel #2 resuelto/)).toBeInTheDocument();
    // The bad log should NOT have been added.
    expect(screen.queryByText(/Duel #99 resuelto/)).not.toBeInTheDocument();
  });

  afterEach(() => {
    cleanup();
  });
});
