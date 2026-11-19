/**
 * RnsAddressInput — controlled input that accepts a .ron name or 0x address.
 *
 * On a complete `*.ron` input, resolves to an on-chain address via the RNS
 * Public Resolver. Partial names while typing ("alice.") never fire a read —
 * only the complete-name predicate gates resolution. A changed name changes
 * the wagmi query args (namehash), which changes the query key and
 * invalidates stale reads; the nonce only re-enables the read after edits.
 *
 * States: idle | resolving | resolved | not-found | error
 *
 * @security RNS names are display-only — they are NFTs that can be transferred.
 * The resolved address is the actual identity. Never trust the name for auth.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import {
  type Address,
  isAddressEqual,
  namehash,
  isAddress as viemIsAddress,
  zeroAddress,
} from 'viem';
import { useReadContract } from 'wagmi';
import { RNS_ADDR_ABI, RNS_RESOLVER_ADDRESSES } from '@/shared/lib/rns';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Check whether the trimmed string looks like a `.ron` name. Case-insensitive
 * by design: a pasted "Alice.RON" is a valid complete name and must not be
 * silently left idle.
 */
function looksLikeRnsName(input: string): boolean {
  return /\.ron$/i.test(input);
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

type RnsAddressInputState = 'idle' | 'resolving' | 'resolved' | 'not-found' | 'error';

/**
 * Derive the component state from a raw value — the single predicate chain
 * shared by typing and by external value changes, so both produce identical
 * state for the same input.
 */
function deriveInputState(
  raw: string,
  errorMessage?: string,
): {
  state: RnsAddressInputState;
  resolvedAddress: string | null;
  customError: string | null;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { state: 'idle', resolvedAddress: null, customError: null };
  if (viemIsAddress(trimmed)) {
    // The zero address is the burn address: a valid checksum but never a
    // valid recipient — explicitly rejected, not fallen through the chain
    // (the typing predicates would swallow it into idle).
    if (isAddressEqual(trimmed, zeroAddress)) {
      return {
        state: 'error',
        resolvedAddress: null,
        customError: 'La dirección cero no es un destinatario válido.',
      };
    }
    return { state: 'resolved', resolvedAddress: trimmed, customError: null };
  }
  if (looksLikeRnsName(trimmed)) {
    return { state: 'resolving', resolvedAddress: null, customError: null };
  }
  if (looksLikeTypingAName(trimmed)) {
    return { state: 'idle', resolvedAddress: null, customError: null };
  }
  return {
    state: 'error',
    resolvedAddress: null,
    customError: errorMessage ?? 'Formato no válido. Usa una dirección 0x o un nombre .ron.',
  };
}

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
 * The `nonce` does not make the query key unique: the args (namehash of the
 * name) change the wagmi query key, which is what invalidates stale reads.
 * The nonce only gates `enabled` — the read is (re)enabled after a name edit.
 */
function useRnsResolve(
  name: string | null,
  chainId: number,
  nonce: number,
): { data: Address | undefined; isLoading: boolean; isError: boolean } {
  const resolverAddress = RNS_RESOLVER_ADDRESSES[chainId];
  return useReadContract({
    address: resolverAddress,
    abi: RNS_ADDR_ABI,
    functionName: 'addr' as const,
    args: name ? [namehash(name)] : undefined,
    // A miss (non-Ronin chainId) has no resolver — disable the read instead
    // of flowing `undefined` into wagmi.
    query: { enabled: !!resolverAddress && !!name && nonce > 0, refetchOnWindowFocus: false },
  });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * RnsAddressInput — controlled input accepting `.ron` names or `0x` addresses.
 *
 * Resolves complete `.ron` names to addresses via the RNS Public Resolver.
 * A new name changes the wagmi query args (namehash), which invalidates the
 * previous read, and partial names never reach the resolver.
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
    if (viemIsAddress(initVal) && !isAddressEqual(initVal, zeroAddress)) return 'resolved';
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

  // Nonce: the read stays disabled until a complete-name value is seen.
  // Seeded to 1 when mounting already in 'resolving' (a complete .ron value)
  // so the first render's read is enabled — otherwise it would never fire and
  // settle a false not-found.
  const nonceRef = useRef(_initState === 'resolving' ? 1 : 0);

  // ── Value-change handling ──────────────────────────────────────────
  // Sync the controlled value prop to the local input field AND re-derive the
  // state machine from it — the same predicate chain as typing, so an
  // external change (e.g. the parent clearing the field after a resolved
  // name) cannot leave a stale resolved address or error on screen.

  useEffect(() => {
    const derived = deriveInputState(value, errorMessage);
    setInputValue(value);
    setState(derived.state);
    setResolvedAddress(derived.resolvedAddress);
    setCustomError(derived.customError);
    // A complete name arriving from outside is a fresh resolution — re-enable
    // the read exactly like a keystroke does (typing advances the nonce).
    if (derived.state === 'resolving') nonceRef.current += 1;
  }, [value, errorMessage]);

  // ── Resolution hook ────────────────────────────────────────────────

  // Only a complete `.ron` name reaches the resolver: a partial name while
  // typing ("alice.") must not fire a read that would flash "no encontrado".
  // The name is lowercased: namehash normalizes case, but the gate and the
  // read must agree on uppercase pastes ("Alice.RON").
  const resolutionName = (() => {
    if (state !== 'resolving') return null;
    const trimmed = inputValue.trim();
    return looksLikeRnsName(trimmed) ? trimmed.toLowerCase() : null;
  })();
  const resolution = useRnsResolve(resolutionName, chainId, nonceRef.current);

  // Process resolution results.
  useEffect(() => {
    if (state !== 'resolving') return;

    if (resolution.isLoading) {
      setState('resolving');
      return;
    }

    if (resolution.isError) {
      // A failed read (RPC error, contract revert) is not the same as the
      // name not existing — surface the error state, not a silent not-found.
      setState('error');
      setResolvedAddress(null);
      return;
    }

    if (
      !resolution.data ||
      !viemIsAddress(resolution.data) ||
      isAddressEqual(resolution.data, zeroAddress)
    ) {
      // Any non-address result (null from a miss, undefined from a disabled
      // read) settles not-found — never 'resolved' with no address. Neither
      // does the zero address: the real RNS resolver answers unregistered
      // names with 0x0…0 instead of reverting, and resolving to it would
      // route future withdraw/deposit flows to the burn address.
      setState('not-found');
      setResolvedAddress(null);
      return;
    }

    setState('resolved');
    setResolvedAddress(resolution.data);
  }, [resolution.data, resolution.isLoading, resolution.isError, state]);

  // Call onChange when a resolution completes (resolved address changed from null).
  useEffect(() => {
    if (resolvedAddress) {
      onChange(resolvedAddress);
    }
  }, [resolvedAddress, onChange]);

  // ── Input handler ──────────────────────────────────────────────────

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setInputValue(newValue);

    // The same predicate chain the external-value effect uses — typing and
    // external values produce identical state.
    const derived = deriveInputState(newValue, errorMessage);
    setState(derived.state);
    setResolvedAddress(derived.resolvedAddress);
    setCustomError(derived.customError);

    // A complete name is a fresh resolution — re-enable the read.
    if (derived.state === 'resolving') nonceRef.current += 1;

    // A valid 0x address is final — report it to the parent immediately.
    if (derived.resolvedAddress) onChange(derived.resolvedAddress);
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
