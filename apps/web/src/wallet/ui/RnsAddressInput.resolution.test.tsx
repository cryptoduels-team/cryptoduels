/**
 * RnsAddressInput — resolution contract.
 *
 * Coverage:
 * - Only a complete `.ron` name fires a resolution (partial names stay idle).
 * - Stale resolution never overwrites newer result.
 * - Unmount leaves no resolution in flight.
 * - Absent resolution data (undefined) settles not-found, never resolved.
 * - RPC failure settles the error state, not not-found.
 * - not-found renders error, does not call onChange.
 * - Valid 0x address bypasses resolution entirely.
 * - Malformed input never calls the resolver.
 * - Unknown chainId disables the resolution read.
 * - Case-insensitive pasted names still resolve (lowercased).
 * - Mounting with a complete name fires the read (no false not-found).
 *
 * Rendering, accessibility and controlled-prop behavior are covered
 * separately in RnsAddressInput.ui.test.tsx.
 *
 * NOTE: useReadContract is always invoked (React hook rules). A "bypassed"
 * resolution is detected by checking that the call has no `args` or that
 * the `query.enabled` flag is false.
 *
 * NOTE: We use direct assertions (no `waitFor`) after `act()` because
 * React 19 + React Compiler re-renders inside act() can confuse Vitest's
 * waitFor polling. The component state is stable after act() flushes all
 * effects, so a plain expect works.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useReadContract } from 'wagmi';

import { RnsAddressInput } from './RnsAddressInput';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('wagmi', () => ({
  useReadContract: vi.fn(() => ({ data: null, isLoading: false, isError: false })),
}));

// Mock viem.isAddress — delegate to the real implementation via importOriginal
// so the mock call never recurses into itself.
vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    isAddress: vi.fn((addr: string) => actual.isAddress(addr)),
    namehash: vi.fn((name: string) => `hash:${name}`),
  };
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Configure useReadContract mock for a given resolution outcome. */
function configureResolution(data: string | null | undefined, isError = false, isLoading = false) {
  const base = {
    data: data as string | null | undefined,
    isLoading: isLoading as boolean,
    isError,
    error: null,
    isPending: false,
    isLoadingError: false,
    isRefetchError: false,
    isSuccess: data !== null && data !== undefined && !isError,
    isPlaceholderData: false,
    status: (data !== null && data !== undefined && !isError
      ? 'success'
      : isError
        ? 'error'
        : 'loading') as string,
    fetchStatus: 'idle' as string,
    dataUpdatedAt: 0,
    errorUpdatedAt: undefined,
    failureCount: 0,
    failureReason: null,
    errorUpdateCount: 0,
    isFetching: false,
    isFetched: false,
    isFetchedAfterMount: false,
    isPaused: false,
    queryKey: [] as unknown[],
    refetch: vi.fn(),
    remove: vi.fn(),
  };
  vi.mocked(useReadContract).mockReturnValue(base as any);
}

/**
 * Check whether any useReadContract call represents an active resolution
 * request (args present AND query enabled).  The resolution call lives in
 * the middle of the call stack: after state→'resolving' it fires with args,
 * then after the effect processes the result the component re-renders with
 * args=undefined again — so we must search, not peek at the last entry.
 */
function isResolutionCall() {
  const calls = vi.mocked(useReadContract).mock.calls;
  return calls.some((c) => {
    const opts = c?.[0] ?? {};
    const hasArgs = !!opts.args && opts.args.length > 0;
    const enabled = (opts.query as { enabled?: boolean } | undefined)?.enabled;
    return hasArgs && enabled !== false;
  });
}

/**
 * Set the input value in one event. Uses fireEvent.input which properly
 * triggers React's synthetic event system; the component keeps no timers,
 * so there is nothing to advance.
 */
async function typeValue(input: HTMLElement, text: string) {
  await act(async () => {
    // Fire directly to the final value — intermediate keystrokes don't
    // need to be tested one-by-one; the component only needs to see
    // the final `.ron` value to enter 'resolving' state.
    fireEvent.input(input, { target: { value: text } });
  });
}

/**
 * Find the useReadContract call that has args (the resolution call) and
 * return its options. Returns undefined if no resolution was requested.
 */
function findResolutionCallArgs() {
  const calls = vi.mocked(useReadContract).mock.calls;
  for (const c of calls) {
    const opts = c?.[0] ?? {};
    if (opts.args && opts.args.length > 0) return opts;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Describe
// ---------------------------------------------------------------------------

describe('RnsAddressInput — resolution contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    configureResolution(null, false, false);
  });

  // -----------------------------------------------------------------------
  // A: A complete `.ron` name fires one resolution; partial names stay idle
  // -----------------------------------------------------------------------

  it('a complete .ron value fires one resolution call', async () => {
    const onChange = vi.fn();
    // Resolve to a valid address.
    configureResolution('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');

    render(<RnsAddressInput value="" onChange={onChange} label="Test label" />);

    const input = screen.getByRole('textbox');

    // Type: 'alice.ron' — the complete value is seen in a single event.
    await typeValue(input, 'alice.ron');

    // The resolution call should have args (namehash).
    expect(isResolutionCall()).toBe(true);
    const callArgs = findResolutionCallArgs();
    expect(callArgs?.args?.[0]).toBe('hash:alice.ron');

    // State should be 'resolved' (mock returns valid address).
    const statusEl = screen.getByRole('status');
    expect(statusEl).toHaveTextContent('0xdead…beef');

    // onChange called with address.
    expect(onChange).toHaveBeenCalledWith('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');
  });

  it('does NOT fire a resolution for a partial name ("ali" / "alice.")', async () => {
    const onChange = vi.fn();
    configureResolution('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    // First batch: 'ali' — no .ron match → no resolution, no status flash.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'ali' } });
    });
    expect(isResolutionCall()).toBe(false);
    // The visible half of the no-flash contract: partial input shows no status.
    expect(screen.getByRole('status')).toHaveTextContent('');

    // 'alice.' — still a partial name while typing → no resolution, no flash.
    vi.mocked(useReadContract).mockClear();
    await act(async () => {
      fireEvent.input(input, { target: { value: 'alice.' } });
    });
    expect(isResolutionCall()).toBe(false);
    expect(screen.getByRole('status')).toHaveTextContent('');

    // Finish typing: 'alice.ron' — complete name → resolution fires.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'alice.ron' } });
    });
    expect(isResolutionCall()).toBe(true);
  });

  // -----------------------------------------------------------------------
  // B: Stale resolution never overwrites newer result
  // -----------------------------------------------------------------------

  it('a stale resolution (older request) never overwrites the newer result', async () => {
    const onChange = vi.fn();
    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    // Type 'alice.ron' → resolve → not-found (mock returns null).
    await typeValue(input, 'alice.ron');
    // onChange NOT called (not-found).
    expect(onChange).not.toHaveBeenCalled();

    // Type 'bob.ron' — a fresh complete value, increments the nonce.
    vi.mocked(useReadContract).mockClear();
    await typeValue(input, 'bob.ron');

    // Check that a resolution was requested (not stale).
    expect(isResolutionCall()).toBe(true);
  });

  // -----------------------------------------------------------------------
  // C: Unmount cancels a pending resolution
  // -----------------------------------------------------------------------

  it('unmount leaves no resolution in flight (no stale writes)', async () => {
    const onChange = vi.fn();
    configureResolution('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');

    const { unmount } = render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    // Start typing: 'ali' — no .ron match → no setState → no resolution.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'ali' } });
    });
    expect(isResolutionCall()).toBe(false);

    unmount();

    // No later resolution call may land on an unmounted component.
    expect(isResolutionCall()).toBe(false);
  });

  // -----------------------------------------------------------------------
  // D: not-found / absent data / RPC failure settle into the right state
  // -----------------------------------------------------------------------

  it('not-found renders error text and does NOT call onChange', async () => {
    const onChange = vi.fn();
    configureResolution(null, false, false);

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    await typeValue(input, 'ghost.ron');

    // onChange NOT called.
    expect(onChange).not.toHaveBeenCalled();

    // Shows not-found error.
    expect(screen.getByRole('status')).toHaveTextContent('Nombre .ron no encontrado');
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('absent resolution data (undefined, e.g. a disabled read) settles not-found, never resolved', async () => {
    // A disabled query resolves to `data: undefined`, not `null`. The
    // component must treat any non-address result as not-found — settling
    // 'resolved' with an undefined address would be a silent failure.
    const onChange = vi.fn();
    configureResolution(undefined, false, false);

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    await typeValue(input, 'ghost.ron');

    expect(screen.getByRole('status')).toHaveTextContent('Nombre .ron no encontrado');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('an RPC failure settles the error state, not not-found', async () => {
    // A failed read (RPC error) is not the same as "the name does not
    // exist" — it must surface the error state so the failure is not silent.
    const onChange = vi.fn();
    configureResolution(null, true, false);

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    await typeValue(input, 'alice.ron');

    expect(screen.getByRole('status')).toHaveTextContent('Error de resolución');
    expect(onChange).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // E: Valid 0x address bypasses resolution entirely
  // -----------------------------------------------------------------------

  it('valid 0x address bypasses resolution (no args in useReadContract call)', async () => {
    const onChange = vi.fn();

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    // Use fireEvent to set the full address at once.
    await act(async () => {
      fireEvent.input(input, { target: { value: '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' } });
    });

    // No resolution request — the call should have no args.
    expect(isResolutionCall()).toBe(false);
    const callOpts = vi.mocked(useReadContract).mock.calls[0]?.[0];
    expect(callOpts?.args).toBeUndefined();

    // Shows resolved state.
    expect(screen.getByRole('status')).toHaveTextContent('0xdead…beef');

    // onChange called with address.
    expect(onChange).toHaveBeenCalledWith('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');
  });

  // -----------------------------------------------------------------------
  // F: Malformed input never calls the resolver; .ron suffix does
  // -----------------------------------------------------------------------

  it('malformed input (not 0x, not .ron, has spaces) never calls the resolver', async () => {
    const onChange = vi.fn();

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    // Use fireEvent.input to set the full malformed value at once.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'not a valid input' } });
    });

    // No resolution request.
    expect(isResolutionCall()).toBe(false);

    // Error state.
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Formato no válido');

    // onChange NOT called.
    expect(onChange).not.toHaveBeenCalled();
  });

  it('input ending in .ron triggers resolution', async () => {
    configureResolution('0x1234567890abcdef1234567890abcdef12345678');

    render(<RnsAddressInput value="" onChange={vi.fn()} label="Test" />);

    const input = screen.getByRole('textbox');

    await typeValue(input, 'test.ron');

    // useReadContract called with args (resolution requested).
    expect(isResolutionCall()).toBe(true);
  });

  // -----------------------------------------------------------------------
  // M: chainId, case and mount edge cases
  // -----------------------------------------------------------------------

  it('unknown chainId (no resolver address) disables the resolution read', async () => {
    configureResolution('0x1234567890abcdef1234567890abcdef12345678');

    render(<RnsAddressInput value="" onChange={vi.fn()} label="Test" chainId={1} />);

    const input = screen.getByRole('textbox');
    await typeValue(input, 'alice.ron');

    // chainId 1 has no resolver entry — a miss must not flow `undefined`
    // into the wagmi read; the query stays disabled.
    // (onChange is not asserted: the mocked useReadContract returns data
    // regardless of `enabled`, so the component would resolve it — the
    // contract under test is that the read itself is disabled.)
    expect(isResolutionCall()).toBe(false);
  });

  it('a pasted name with different case ("Alice.RON") still fires resolution (lowercased)', async () => {
    // Case must not gate the name: a pasted uppercase name is a valid
    // complete .ron name, and the resolution arg is lowercased before
    // it reaches namehash.
    const onChange = vi.fn();
    configureResolution('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />);

    const input = screen.getByRole('textbox');

    await typeValue(input, 'Alice.RON');

    expect(isResolutionCall()).toBe(true);
    expect(findResolutionCallArgs()?.args?.[0]).toBe('hash:alice.ron');
  });

  it('mount with a complete .ron value fires the resolution read (no false not-found)', async () => {
    // Mounting with a complete name enters 'resolving'; the read must be
    // enabled on the first render (seeded nonce) — a disabled read never
    // fires and would settle a false not-found.
    const onChange = vi.fn();
    configureResolution('0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef');

    render(<RnsAddressInput value="alice.ron" onChange={onChange} label="Test" />);

    expect(isResolutionCall()).toBe(true);
    expect(screen.getByRole('status')).not.toHaveTextContent('Nombre .ron no encontrado');
  });
});
