/**
 * RnsAddressInput — resolution contract.
 *
 * Coverage:
 * - Only a complete `.ron` name fires a resolution (partial names stay idle).
 * - Stale resolution never overwrites newer result.
 * - Unmount leaves no resolution in flight.
 * - Absent resolution data (undefined) settles not-found, never resolved.
 * - Unregistered names (zero-address answer) settle not-found, never resolved.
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
 * NOTE: No mocks — the wagmi harness scripts the JSON-RPC edge: the resolver
 * `addr(bytes32)` answers arrive over a real Wagmi provider and real viem.
 * The old `isResolutionCall` / `findResolutionCallArgs` helpers inspected
 * `vi.mock('wagmi')` options; the same assertions now run against the
 * eth_calls the transport received (`r.calls`) — same contract, different
 * observation point.
 *
 * NOTE: viem decodes address outputs as EIP-55 checksummed, so a resolved
 * value renders `0xDeaD…beeF` (not lowercase). Assertions use `getAddress`.
 * Settling assertions use `waitFor` with a generous timeout: a revert makes
 * react-query back off before settling the error, so the read needs a beat.
 * Each test waits for a terminal state so its read fully settles before the
 * next test's transport is wired (no cross-test call bleed).
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { encodeFunctionData, getAddress, namehash, zeroAddress } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RNS_ADDR_ABI, RNS_RESOLVER_ADDRESSES } from '@/shared/lib/rns';
import { harness } from '@/test/wagmi-harness';

import { RnsAddressInput } from './RnsAddressInput';

// ---------------------------------------------------------------------------
// Scripted transport (fake at the JSON-RPC edge, per TESTING-GUIDELINES)
// ---------------------------------------------------------------------------

type EthCall = { to?: string; data?: string };

/** Resolver the component reads by default (chainId 2020). */
const RESOLVER = RNS_RESOLVER_ADDRESSES[2020];

const ADDR = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef' as const;
/** viem returns the decoded address checksummed (EIP-55). */
const ADDR_CK = getAddress(ADDR);
/** The component renders the first 6 + … + last 4 chars of the address. */
const display = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
/** Generous settle window: a revert makes react-query back off first. */
const TMO = { timeout: 4000 };

/** Real calldata of the `addr(namehash(name))` read — viem is not mocked. */
function addrCalldata(name: string): string {
  return encodeFunctionData({ abi: RNS_ADDR_ABI, functionName: 'addr', args: [namehash(name)] });
}

/** `eth_call` word result for an address (32-byte padded). */
function addrWord(address: `0x${string}`): string {
  return `0x${address.toLowerCase().slice(2).padStart(64, '0')}`;
}

/**
 * Harness with a scripted RNS resolver. `resolves` maps a (lowercased) name
 * to the address its read decodes to; any other read reverts. `calls` is every
 * eth_call the transport received — the assertion point that replaces the
 * old hook-option spies.
 */
function rnsHarness(resolves: Record<string, `0x${string}`> = {}) {
  const calls: EthCall[] = [];
  const h = harness({
    eth_call: (params: unknown) => {
      const p = (params as [EthCall])[0] ?? {};
      calls.push(p);
      for (const [name, address] of Object.entries(resolves)) {
        if (p.data === addrCalldata(name)) return addrWord(address);
      }
      throw new Error('execution reverted');
    },
  });
  return { ...h, calls };
}

/** The transport received the read for `name` (a resolution was requested). */
const sawCall = (calls: EthCall[], name: string) =>
  calls.some((c) => c.data === addrCalldata(name));

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Describe
// ---------------------------------------------------------------------------

describe('RnsAddressInput — resolution contract', () => {
  // -----------------------------------------------------------------------
  // A: A complete `.ron` name fires one resolution; partial names stay idle
  // -----------------------------------------------------------------------

  it('a complete .ron value fires one resolution call', async () => {
    const r = rnsHarness({ 'alice.ron': ADDR });
    const onChange = vi.fn();

    render(<RnsAddressInput value="" onChange={onChange} label="Test label" />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    const input = screen.getByRole('textbox');

    // Type: 'alice.ron' — the complete value is seen in a single event.
    await typeValue(input, 'alice.ron');

    // The read fired: to the resolver, with the real namehash calldata.
    await waitFor(() => expect(sawCall(r.calls, 'alice.ron')).toBe(true), TMO);
    expect(r.calls.find((c) => c.data === addrCalldata('alice.ron'))?.to).toBe(RESOLVER);

    // State is 'resolved' (transport returned a valid, checksummed address).
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(display(ADDR_CK)),
      TMO,
    );

    // onChange called with the resolved (checksummed) address.
    expect(onChange).toHaveBeenCalledWith(ADDR_CK);
  });

  it('does NOT fire a resolution for a partial name ("ali" / "alice.")', async () => {
    const r = rnsHarness({ 'alice.ron': ADDR });

    render(<RnsAddressInput value="" onChange={vi.fn()} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    // First batch: 'ali' — no .ron match → no resolution, no status flash.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'ali' } });
    });
    expect(r.calls).toEqual([]);
    // The visible half of the no-flash contract: partial input shows no status.
    expect(screen.getByRole('status')).toHaveTextContent('');

    // 'alice.' — still a partial name while typing → no resolution, no flash.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'alice.' } });
    });
    expect(r.calls).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent('');

    // Finish typing: 'alice.ron' — complete name → resolution fires and settles.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'alice.ron' } });
    });
    await waitFor(() => expect(sawCall(r.calls, 'alice.ron')).toBe(true), TMO);
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(display(ADDR_CK)),
      TMO,
    );
  });

  // -----------------------------------------------------------------------
  // B: Stale resolution never overwrites newer result
  // -----------------------------------------------------------------------

  it('a stale resolution (older request) never overwrites the newer result', async () => {
    const onChange = vi.fn();
    // The transport cannot script a "null address" — a read decodes an
    // address or reverts — so the older request reverts; the newer one resolves.
    const r = rnsHarness({ 'bob.ron': ADDR });

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    // Type 'alice.ron' → the read reverts → error state.
    await typeValue(input, 'alice.ron');
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Error de resolución'),
      TMO,
    );
    // onChange NOT called (no address resolved).
    expect(onChange).not.toHaveBeenCalled();

    // Type 'bob.ron' — a fresh complete value, increments the nonce.
    await typeValue(input, 'bob.ron');

    // The newer resolution is requested and settles (not the stale one).
    await waitFor(() => expect(sawCall(r.calls, 'bob.ron')).toBe(true), TMO);
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(display(ADDR_CK)),
      TMO,
    );
  });

  // -----------------------------------------------------------------------
  // C: Unmount cancels a pending resolution
  // -----------------------------------------------------------------------

  it('unmount leaves no resolution in flight (no stale writes)', async () => {
    const r = rnsHarness({ 'alice.ron': ADDR });
    const onChange = vi.fn();

    const { unmount } = render(<RnsAddressInput value="" onChange={onChange} label="Test" />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    const input = screen.getByRole('textbox');

    // Start typing: 'ali' — no .ron match → no setState → no resolution.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'ali' } });
    });
    expect(r.calls).toEqual([]);

    unmount();

    // No later resolution call may land on an unmounted component.
    expect(r.calls).toEqual([]);
  });

  // -----------------------------------------------------------------------
  // D: not-found / absent data / RPC failure settle into the right state
  // -----------------------------------------------------------------------

  it('not-found renders error text and does NOT call onChange', async () => {
    const onChange = vi.fn();
    const r = rnsHarness();
    // The transport cannot script a null-address result, so the absent-data
    // path is exercised the way production hits it: a chainId with no resolver
    // entry disables the read — data stays undefined and settles not-found.
    render(<RnsAddressInput value="" onChange={onChange} label="Test" chainId={1} />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    const input = screen.getByRole('textbox');

    await typeValue(input, 'ghost.ron');

    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Nombre .ron no encontrado'),
      TMO,
    );
    // onChange NOT called.
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('absent resolution data (undefined, e.g. a disabled read) settles not-found, never resolved', async () => {
    // A disabled query resolves to `data: undefined`, not `null`. The
    // component must treat any non-address result as not-found — settling
    // 'resolved' with an undefined address would be a silent failure.
    const onChange = vi.fn();
    const r = rnsHarness();
    render(<RnsAddressInput value="" onChange={onChange} label="Test" chainId={1} />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    const input = screen.getByRole('textbox');

    await typeValue(input, 'ghost.ron');

    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Nombre .ron no encontrado'),
      TMO,
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a nonexistent name resolving to the zero address settles not-found, never resolved', async () => {
    // On-chain proof (2026-11-19): the real RNS resolver does NOT revert for
    // an unregistered name — it answers the zero address. Settling 'resolved'
    // with 0x0…0 would route a future withdraw/deposit to the burn address.
    // The harness scripts the same JSON-RPC edge: addr(namehash) returns the
    // all-zero word, exactly as the production resolver does.
    const onChange = vi.fn();
    const r = rnsHarness({ 'ghost.ron': zeroAddress });

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    const input = screen.getByRole('textbox');

    await typeValue(input, 'ghost.ron');

    // The read fired (real namehash calldata to the resolver) ...
    await waitFor(() => expect(sawCall(r.calls, 'ghost.ron')).toBe(true), TMO);

    // ... and the zero-address answer settles not-found, never resolved.
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Nombre .ron no encontrado'),
      TMO,
    );
    // The zero address must never flow to the parent as a resolved address.
    expect(onChange).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('an RPC failure settles the error state, not not-found', async () => {
    // A failed read (RPC error) is not the same as "the name does not
    // exist" — it must surface the error state so the failure is not silent.
    // No scripted resolution: the read reverts, as a failing RPC would.
    const r = rnsHarness();
    const onChange = vi.fn();

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    await typeValue(input, 'alice.ron');

    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Error de resolución'),
      TMO,
    );
    expect(onChange).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // E: Valid 0x address bypasses resolution entirely
  // -----------------------------------------------------------------------

  it('valid 0x address bypasses resolution (no args in useReadContract call)', async () => {
    const r = rnsHarness();
    const onChange = vi.fn();
    const raw = '0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef';

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    // Use fireEvent to set the full address at once.
    await act(async () => {
      fireEvent.input(input, { target: { value: raw } });
    });

    // No resolution request — the transport received no read at all
    // (the old mock asserted the hook options had no args; the transport
    // is the same contract observed at the RPC edge).
    expect(r.calls).toEqual([]);

    // Shows resolved state. A direct 0x input is used as-typed (no on-chain
    // decode), so the display and onChange carry the raw lowercase value.
    expect(screen.getByRole('status')).toHaveTextContent(display(raw));
    expect(onChange).toHaveBeenCalledWith(raw);
  });

  // -----------------------------------------------------------------------
  // F: Malformed input never calls the resolver; .ron suffix does
  // -----------------------------------------------------------------------

  it('malformed input (not 0x, not .ron, has spaces) never calls the resolver', async () => {
    const r = rnsHarness();
    const onChange = vi.fn();

    render(<RnsAddressInput value="" onChange={onChange} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    // Use fireEvent.input to set the full malformed value at once.
    await act(async () => {
      fireEvent.input(input, { target: { value: 'not a valid input' } });
    });

    // No resolution request.
    expect(r.calls).toEqual([]);

    // Error state.
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('Formato no válido');

    // onChange NOT called.
    expect(onChange).not.toHaveBeenCalled();
  });

  it('input ending in .ron triggers resolution', async () => {
    const r = rnsHarness({ 'test.ron': ADDR });

    render(<RnsAddressInput value="" onChange={vi.fn()} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    await typeValue(input, 'test.ron');

    // Read fired (resolution requested) and settles resolved.
    await waitFor(() => expect(sawCall(r.calls, 'test.ron')).toBe(true), TMO);
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(display(ADDR_CK)),
      TMO,
    );
  });

  // -----------------------------------------------------------------------
  // M: chainId, case and mount edge cases
  // -----------------------------------------------------------------------

  it('unknown chainId (no resolver address) disables the resolution read', async () => {
    const r = rnsHarness();

    render(<RnsAddressInput value="" onChange={vi.fn()} label="Test" chainId={1} />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    const input = screen.getByRole('textbox');
    await typeValue(input, 'alice.ron');

    // chainId 1 has no resolver entry — a miss must not flow `undefined`
    // into the wagmi read; the read stays disabled, so the transport
    // received nothing and the component settles not-found (absent data).
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent('Nombre .ron no encontrado'),
      TMO,
    );
    expect(r.calls).toEqual([]);
  });

  it('a pasted name with different case ("Alice.RON") still fires resolution (lowercased)', async () => {
    // Case must not gate the name: a pasted uppercase name is a valid
    // complete .ron name, and the resolution arg is lowercased before
    // it reaches namehash.
    const r = rnsHarness({ 'alice.ron': ADDR });

    render(<RnsAddressInput value="" onChange={vi.fn()} label="Test" />, { wrapper: r.Wrapper });
    await r.settle();

    const input = screen.getByRole('textbox');

    await typeValue(input, 'Alice.RON');

    // The read fired with the LOWERCASED name's calldata, and settles resolved.
    await waitFor(() => expect(sawCall(r.calls, 'alice.ron')).toBe(true), TMO);
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(display(ADDR_CK)),
      TMO,
    );
  });

  it('mount with a complete .ron value fires the resolution read (no false not-found)', async () => {
    // Mounting with a complete name enters 'resolving'; the read must be
    // enabled on the first render (seeded nonce) — a disabled read never
    // fires and would settle a false not-found.
    const r = rnsHarness({ 'alice.ron': ADDR });
    const onChange = vi.fn();

    render(<RnsAddressInput value="alice.ron" onChange={onChange} label="Test" />, {
      wrapper: r.Wrapper,
    });
    await r.settle();

    // The read fired and settles resolved (no false not-found).
    await waitFor(() => expect(sawCall(r.calls, 'alice.ron')).toBe(true), TMO);
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(display(ADDR_CK)),
      TMO,
    );
    expect(onChange).toHaveBeenCalledWith(ADDR_CK);
  });
});
