'use client';

import { useId, useState } from 'react';
import { useRnsAddress } from '@sky-mavis/tanto-widget';
import { CHAIN_ID } from '@/contracts/addresses';
import { cn } from '@/shared/lib/cn';

interface RnsAddressInputProps {
  onResolve: (address: `0x${string}`) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Input that resolves .ron names to hex addresses.
 * Accepts .ron names or raw hex addresses. Shows resolution status.
 *
 * @security Display-only — never use the .ron name for on-chain calls.
 */
export function RnsAddressInput({
  onResolve,
  placeholder = 'player.ron o 0x...',
  disabled = false,
  className,
}: RnsAddressInputProps) {
  const errorId = useId();
  const [inputValue, setInputValue] = useState('');
  const [status, setStatus] = useState<'idle' | 'resolving' | 'resolved' | 'error'>('idle');
  const [resolvedAddress, setResolvedAddress] = useState<string | null>(null);

  const isRonName = inputValue.endsWith('.ron') && inputValue.length > 4;
  const { data: rnsAddress, isLoading } = useRnsAddress({
    name: isRonName ? inputValue : undefined,
    chainId: CHAIN_ID,
  });

  function handleSubmit(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;

    if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
      setStatus('resolved');
      setResolvedAddress(trimmed);
      onResolve(trimmed as `0x${string}`);
      return;
    }

    if (isRonName && rnsAddress) {
      setStatus('resolved');
      setResolvedAddress(rnsAddress);
      onResolve(rnsAddress);
      return;
    }

    if (isRonName && isLoading) {
      setStatus('resolving');
      return;
    }

    setStatus('error');
    setResolvedAddress(null);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter') handleSubmit(inputValue);
  }

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <input
        type="text"
        value={inputValue}
        onChange={(e) => {
          setInputValue(e.target.value);
          setStatus('idle');
          setResolvedAddress(null);
        }}
        onKeyDown={handleKeyDown}
        onBlur={() => handleSubmit(inputValue)}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={status === 'error' ? errorId : undefined}
        aria-invalid={status === 'error'}
        className={cn(
          'w-full rounded-full border bg-background px-4 py-3',
          'font-body text-[15px] text-foreground placeholder:text-text-dimmed',
          'transition-colors focus:outline-none focus:ring-2 focus:ring-accent',
          status === 'error' ? 'border-danger focus:ring-danger' : 'border-border-subtle',
        )}
      />
      {status === 'resolving' && (
        <span className="font-body text-[12px] text-text-dimmed" aria-live="polite">
          Resolviendo nombre RNS...
        </span>
      )}
      {status === 'resolved' && resolvedAddress && (
        <span className="font-body text-[12px] text-accent" aria-live="polite">
          {isRonName ? `${inputValue} → ` : ''}
          {`${resolvedAddress.slice(0, 6)}...${resolvedAddress.slice(-4)}`}
        </span>
      )}
      {status === 'error' && (
        <span id={errorId} role="alert" className="font-body text-[12px] text-danger-hover">
          Formato no válido: introduce un nombre .ron o una dirección 0x...
        </span>
      )}
    </div>
  );
}
