/**
 * `makeWsValue` / `wsWrapper` replace ten suites that mocked our own
 * `WebSocketProvider` module. The contract worth pinning is the one components
 * rely on: a real provider fills the context and `useWsContext` reads it back.
 */
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useWsContext } from '@/ws/WebSocketProvider';
import { makeWsValue, wsWrapper } from './ws-context.js';

function Probe() {
  const { state, matchPhase, queuePosition, send, dispatch } = useWsContext();
  return (
    <div>
      <span data-testid="state">{state}</span>
      <span data-testid="phase">{matchPhase}</span>
      <span data-testid="queue">{queuePosition ?? 'none'}</span>
      <button type="button" onClick={() => send({ type: 'queue:join', tierId: 1 } as never)}>
        send
      </button>
      <button type="button" onClick={() => dispatch({ type: 'clear_pending_game_start' } as never)}>
        dispatch
      </button>
    </div>
  );
}

describe('makeWsValue', () => {
  it('defaults to a connected client that is idle and matched to nothing', () => {
    const value = makeWsValue();

    expect(value.state).toBe('connected');
    expect(value.matchPhase).toBe('idle');
    expect(value.queuePosition).toBeNull();
    expect(value.activeDuelId).toBeNull();
    expect(value.opponent).toBeNull();
    expect(value.isOpponentBot).toBe(false);
    expect(value.matchedGameType).toBeNull();
    expect(value.duelResult).toBeNull();
    expect(value.pendingGameStart).toBeNull();
    expect(value.pendingPongGameStart).toBeNull();
  });

  it('keeps every override and fills the rest', () => {
    const value = makeWsValue({ matchPhase: 'searching', queuePosition: 3 });

    expect(value.matchPhase).toBe('searching');
    expect(value.queuePosition).toBe(3);
    // Untouched fields still hold their defaults, so a partial override is safe.
    expect(value.state).toBe('connected');
    expect(typeof value.subscribe).toBe('function');
  });
});

describe('wsWrapper', () => {
  it('lets useWsContext read the value through the real context', () => {
    render(<Probe />, {
      wrapper: wsWrapper({ state: 'reconnecting', matchPhase: 'matched', queuePosition: 2 }),
    });

    expect(screen.getByTestId('state')).toHaveTextContent('reconnecting');
    expect(screen.getByTestId('phase')).toHaveTextContent('matched');
    expect(screen.getByTestId('queue')).toHaveTextContent('2');
  });

  it('passes the send and dispatch callbacks the component invokes', () => {
    const send = vi.fn();
    const dispatch = vi.fn();
    render(<Probe />, { wrapper: wsWrapper({ send, dispatch }) });

    screen.getByRole('button', { name: 'send' }).click();
    screen.getByRole('button', { name: 'dispatch' }).click();

    expect(send).toHaveBeenCalledWith({ type: 'queue:join', tierId: 1 });
    expect(dispatch).toHaveBeenCalledWith({ type: 'clear_pending_game_start' });
  });

  it('re-reads the overrides on every render, so a fixture change is visible', () => {
    const fixture = { matchPhase: 'idle' as const };
    const Wrapper = wsWrapper(() => ({ matchPhase: fixture.matchPhase }));

    const { rerender } = render(<Probe />, { wrapper: Wrapper });
    expect(screen.getByTestId('phase')).toHaveTextContent('idle');

    fixture.matchPhase = 'searching' as never;
    rerender(<Probe />);
    expect(screen.getByTestId('phase')).toHaveTextContent('searching');
  });

  it('makes useWsContext throw when no provider is present', () => {
    // The guard is the reason a test must wrap the component, not mock the hook.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => render(<Probe />)).toThrow();
    } finally {
      quiet.mockRestore();
    }
  });
});
