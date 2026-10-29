/**
 * RnsAddressInput — controlled input that accepts a .ron name or 0x address.
 *
 * On `*.ron` input, resolves to an on-chain address via the RNS Public Resolver.
 * Debounce: 300 ms, cancels previous timer on new keystroke and on unmount.
 *
 * States: idle | resolving | resolved | not-found | error
 *
 * @security RNS names are display-only — they are NFTs that can be transferred.
 * The resolved address is the actual identity. Never trust the name for auth.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { type Address, namehash, isAddress as viemIsAddress } from 'viem';
import { useReadContract } from 'wagmi';
import { RNS_ADDR_ABI, RNS_RESOLVER_ADDRESSES } from '@/shared/lib/rns';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Check whether the trimmed string looks like a `.ron` name. */
function looksLikeRnsName(input: string): boolean {
  return /\.ron$/.test(input);
}

/**
 * Heuristic: is the input plausibly a name being typed (e.g. "alic", "alic.",
 * "a1.b2.c")?  If so, stay idle — the user may still be typing a valid name.
 * Only "clearly malformed" (spaces, special chars) goes to error immediately.
 */
function looksLikeTypingAName(input: string): boolean {
  // Matches: alphanumeric, dots, hyphens, underscores, and common TLD endings
  // like .com, .eth, .ron, etc.  Rejects spaces, special chars, etc.
  return /^[a-zA-Z0-9._-]+$/.test(input);
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RnsAddressInputState = 'idle' | 'resolving' | 'resolved' | 'not-found' | 'error';

export interface RnsAddressInputProps {
  /** Controlled value (name or address). */
  value: string;
  /** Callback fired when resolution succeeds (resolved address). */
  onChange: (address: string) => void;
  /** ARIA label for the input. */
  label?: string;
  /** Chain ID for resolution (default: 2020 = Ronin Mainnet). */
  chainId?: number;
  /** Disable the input. */
  disabled?: boolean;
  /** Optional error message override (bypasses auto-detection). */
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// Internal resolution hook (per-instance query)
// ---------------------------------------------------------------------------

/**
 * Resolve a `.ron` name to an address via the RNS Public Resolver.
 *
 * The `nonce` parameter makes the query key unique: advancing it invalidates
 * stale reads, so only the latest resolution can overwrite state.
 */
function useRnsResolve(
  name: string | null,
  chainId: number,
  nonce: number,
): { data: Address | null; isLoading: boolean; isError: boolean } {
  return useReadContract({
    address: RNS_RESOLVER_ADDRESSES[chainId],
    abi: RNS_ADDR_ABI,
    functionName: 'addr' as const,
    args: name ? [namehash(name)] : undefined,
    query: { enabled: !!name && nonce > 0, refetchOnWindowFocus: false },
  }) as { data: Address | null; isLoading: boolean; isError: boolean };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * RnsAddressInput — controlled input accepting `.ron` names or `0x` addresses.
 *
 * Resolves `.ron` names to addresses via the RNS Public Resolver with a
 * 300 ms debounce. On unmount or new keystroke, the previous resolution is
 * cancelled (via debounce clearTimeout + wagmi query nonce invalidation).
 *
 * @example
 * ```tsx
 * <RnsAddressInput value={address} onChange={setAddress} />
 * ```
 */
export function RnsAddressInput(props: RnsAddressInputProps) {
  const {
    value,
    onChange,
    label = 'Dirección .ron o 0x',
    chainId = 2020,
    disabled = false,
    errorMessage,
  } = props;

  // ── State ──────────────────────────────────────────────────────────
  // Initialise state from the controlled value on mount so the component
  // starts in the correct visual state (resolved for 0x, error for
  // malformed, resolving for .ron names, idle for empty).

  const initVal = value.trim();
  const _initState: RnsAddressInputState = (() => {
    if (!initVal) return 'idle';
    if (viemIsAddress(initVal)) return 'resolved';
    if (looksLikeRnsName(initVal)) return 'resolving';
    return 'error';
  })();

  const [inputValue, setInputValue] = useState(value);
  const [state, setState] = useState<RnsAddressInputState>(_initState);
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(
    _initState === 'resolved' && viemIsAddress(initVal) ? initVal : null,
  );
  const [customError, setCustomError] = useState<string | null>(
    _initState === 'error'
      ? (errorMessage ?? 'Formato no válido. Usa una dirección 0x o un nombre .ron.')
      : null,
  );

  // Debounce timer — cancelled on unmount or new keystroke.
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Nonce: advancing it invalidates stale reads from useRnsResolve.
  const nonceRef = useRef(0);

  // Debounced query name: set only when the 300 ms window settles, so
  // keystrokes never arm an on-chain call on their own.
  const [queryName, setQueryName] = useState<string | null>(null);

  // Mounted guard: prevent stale writes on unmount.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // ── Value-change handling ──────────────────────────────────────────
  // Sync the controlled value prop to the local input field. The state
  // machine tracks user interaction — the parent may only need to update
  // the input display, not re-validate (which would cause an infinite
  // loop when the component calls onChange and the parent echoes it back
  // as a new value prop).

  useEffect(() => {
    setInputValue(value);
  }, [value]);

  // ── Resolution hook ────────────────────────────────────────────────

  const resolution = useRnsResolve(
    state === 'resolving' ? queryName : null,
    chainId,
    nonceRef.current,
  );

  // Process resolution results — only write while mounted.
  useEffect(() => {
    if (!mountedRef.current) return;
    if (state !== 'resolving') return;
    // No debounced query armed yet: the idle/mock read is not a result.
    if (queryName === null) return;
    // A newer name is still settling: its result must not exit 'resolving'.
    if (debounceTimerRef.current !== null) return;

    if (resolution.isLoading) {
      setState('resolving');
      return;
    }

    if (resolution.isError || resolution.data === null || resolution.data === '0x') {
      setState('not-found');
      setResolvedAddress(null);
      return;
    }

    setState('resolved');
    setResolvedAddress(resolution.data);
  }, [resolution.data, resolution.isLoading, resolution.isError, state, queryName]);

  // Call onChange when a resolution completes (resolved address changed from null).
  useEffect(() => {
    if (resolvedAddress) {
      onChange(resolvedAddress);
    }
  }, [resolvedAddress, onChange]);

  // Cleanup: cancel debounce timer on unmount.
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  // ── Input handler ──────────────────────────────────────────────────

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setInputValue(newValue);

    // Cancel any pending resolution.
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = newValue.trim();

    // Empty → reset to idle.
    if (!trimmed) {
      setState('idle');
      setResolvedAddress(null);
      setCustomError(null);
      return;
    }

    // Valid 0x address → skip resolution entirely.
    if (viemIsAddress(trimmed)) {
      setState('resolved');
      setResolvedAddress(trimmed);
      setCustomError(null);
      onChange(trimmed);
      return;
    }

    // Looks like a .ron name → debounce and resolve.
    if (looksLikeRnsName(trimmed)) {
      setState('resolving');
      setCustomError(null);

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        if (!mountedRef.current) return;
        nonceRef.current++;
        setQueryName(trimmed);
      }, 300);
      return;
    }

    // Plausibly typing a name (alphanumeric + dots, hyphens, underscores)
    // — stay idle; the user may still be typing a valid name.
    if (looksLikeTypingAName(trimmed)) {
      if (state === 'error') {
        setState('idle');
        setCustomError(null);
      }
      return;
    }

    // Clearly malformed — reject client-side without network call.
    setState('error');
    setCustomError(errorMessage ?? 'Formato no válido. Usa una dirección 0x o un nombre .ron.');
    setResolvedAddress(null);
  };

  // ── Status rendering ───────────────────────────────────────────────

  const statusText = (() => {
    if (customError) return customError;
    switch (state) {
      case 'resolved':
        return resolvedAddress ? `${resolvedAddress.slice(0, 6)}…${resolvedAddress.slice(-4)}` : '';
      case 'not-found':
        return 'Nombre .ron no encontrado';
      case 'error':
        return customError ?? 'Error de resolución';
      case 'resolving':
        return 'Resolviendo…';
      default:
        return '';
    }
  })();

  const isErrorState = state === 'not-found' || state === 'error';
  const statusId = 'rns-address-status';

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="rns-address-input" className="text-sm font-medium text-foreground">
        {label}
      </label>
      <input
        id="rns-address-input"
        type="text"
        value={inputValue}
        onChange={handleInputChange}
        disabled={disabled}
        aria-label={label}
        aria-invalid={isErrorState}
        aria-describedby={statusText ? statusId : undefined}
        className={`rounded-lg border bg-background px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-accent ${
          isErrorState
            ? 'border-red-500/60 focus:ring-red-500'
            : 'border-border-subtle focus:border-accent'
        } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
        placeholder="ejemplo.ron o 0x..."
      />
      <p
        id={statusId}
        aria-live="polite"
        role="status"
        className={`min-h-[20px] text-xs ${
          isErrorState
            ? 'text-red-500'
            : state === 'resolving'
              ? 'text-amber-500'
              : 'text-text-muted'
        }`}
      >
        {statusText}
      </p>
    </div>
  );
}
