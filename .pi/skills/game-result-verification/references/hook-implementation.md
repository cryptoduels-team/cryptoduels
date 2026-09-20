# Game Result Verification — Hook Implementation

Extended implementation patterns for `useDuelResultVerification` and `DuelResultVerifier`.
The current production hook lives at `apps/web/src/duels/hooks/useDuelResultVerification.ts`.
Load this file only when extending the hook (race conditions, polling fallback, finalized state).

> **State machine**: production is now a discriminated union — `pending | optimistic | verified | finalized | mismatch`
> with absorbing terminal states (`useDuelResultVerification.ts`, grv-03/grv-04 implement §5 and §6 below).
> `timeout` lives in `apps/web/src/shared/lib/verification-reducer.ts` (or a parent timer).
> See SKILL.md §2 for the full diagram.

---

## 1. Baseline Hook Pattern (minimal reading reference)

This is the minimal pattern — keep it as the reading baseline. The production file at
`apps/web/src/duels/hooks/useDuelResultVerification.ts` additionally wires `extractAndVerifyDuelLog`
(from `apps/web/src/duels/lib/duel-log-verifier.ts`), a `terminalRef` absorbing guard, the
`useBlockNumber` finality transition (§5), and sessionStorage persistence/restore (§6).
Treat the repo file as source of truth. Do NOT add `useCallback`/`useMemo`
(React Compiler is active and bans manual memoization).

```typescript
// Illustrative minimal pattern — production file adds union states, verifier extraction,
// terminal guard, finality, and persistence (see note above)
'use client';

// Error tracking import is vendor-agnostic — replace with your error tracking SDK
import { useState } from 'react';
import { useWatchContractEvent } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

export type VerificationState = 'pending' | 'optimistic' | 'verified' | 'mismatch';

interface VerifiedResult {
  winner: `0x${string}`;
  prize: bigint;
  seed: bigint;
  gameType: number;
}

export function useDuelResultVerification(
  duelId: bigint | undefined,
  wsWinner: `0x${string}` | undefined,
) {
  const [state, setState] = useState<VerificationState>('pending');
  const [verifiedResult, setVerifiedResult] = useState<VerifiedResult | null>(null);

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: 'DuelResolved',
    chainId: CHAIN_ID,
    enabled: !!VAULT_ADDRESS && !!duelId,
    onLogs: (logs) => {
      for (const log of logs) {
        if (log.args.duelId !== duelId) continue;

        const { winner, prize, seed, gameType } = log.args;
        if (!winner || prize === undefined || seed === undefined || gameType === undefined) {
          continue;
        }

        const result: VerifiedResult = { winner, prize, seed, gameType };
        setVerifiedResult(result);

        if (wsWinner && result.winner.toLowerCase() !== wsWinner.toLowerCase()) {
          setState('mismatch');
          errorReport.captureMessage('Duel result mismatch: WS vs on-chain winner', {
            level: 'fatal',
            tags: { security: 'result-mismatch' },
            extra: {
              wsWinner,
              chainWinner: result.winner,
              duelId: duelId?.toString(),
            },
          });
        } else {
          setState('verified');
        }
        break;
      }
    },
  });

  return {
    state,
    verifiedResult,
    /** Set state to optimistic when WS result arrives before chain event */
    markOptimistic: () => setState('optimistic'),
  };
}
```

---

## 2. DuelResultVerifier UI Component

Composes the hook with WS context. Note: prize amount only displayed once the chain `verifiedResult` exists.

> Production lives at `apps/web/src/duels/ui/DuelResultVerifier.tsx`: it additionally renders a
> `finalized` branch, formats the amount through `PrizeDisplay`, and auto-calls `markOptimistic()`
> on mount when a `wsWinner` is present while still `pending`.

```tsx
// apps/web/src/duels/ui/DuelResultVerifier.tsx — simplified reference; see note above
'use client';

import { formatUnits } from 'viem';
import { useDuelResultVerification } from '../hooks/useDuelResultVerification';

interface Props {
  duelId: bigint;
  wsWinner?: `0x${string}`;
  playerAddress: `0x${string}`;
  onCancelDuel?: () => void;
}

export function DuelResultVerifier({ duelId, wsWinner, playerAddress, onCancelDuel }: Props) {
  const { state, verifiedResult } = useDuelResultVerification(duelId, wsWinner);
  const isWinner = verifiedResult?.winner.toLowerCase() === playerAddress.toLowerCase();

  return (
    <div role="status" aria-live="polite">
      {state === 'pending' && <p>Resolviendo duelo...</p>}

      {state === 'optimistic' && (
        <p>
          Resultado provisional —{' '}
          <span aria-label="verificando en blockchain">verificando...</span>
        </p>
      )}

      {state === 'verified' && verifiedResult && (
        <div>
          <span aria-label="Resultado verificado en blockchain">Verificado on-chain</span>
          {isWinner && (
            <p>Ganaste {formatUnits(verifiedResult.prize, 6)} USDC</p>
          )}
        </div>
      )}

      {state === 'mismatch' && verifiedResult && (
        <div role="alert">
          <strong>Discrepancia detectada</strong>
          <p>El resultado on-chain prevalece. Funds siguen al ganador real.</p>
          {isWinner && (
            <p>Ganaste {formatUnits(verifiedResult.prize, 6)} USDC</p>
          )}
        </div>
      )}

      {/* TIMEOUT state is a planned extension — currently handled by parent via timer */}
      {onCancelDuel && state === 'pending' && (
        <button onClick={onCancelDuel}>Cancelar duelo</button>
      )}
    </div>
  );
}
```

---

## 3. Race Condition: Event Arrives Before WS

The current hook handles WS-then-event ordering. For the inverse (event arrives before WS),
extend with a pending ref so cross-validation happens whichever arrives last:

```typescript
import { useRef } from 'react';

// Inside the hook
const pendingChainResultRef = useRef<VerifiedResult | null>(null);
const pendingWsWinnerRef = useRef<typeof wsWinner>(undefined);

// In onLogs — store the chain result; cross-validate if WS already arrived
const result: VerifiedResult = { winner, prize, seed, gameType };
pendingChainResultRef.current = result;
setVerifiedResult(result);

const knownWsWinner = wsWinner ?? pendingWsWinnerRef.current;
if (knownWsWinner && result.winner.toLowerCase() !== knownWsWinner.toLowerCase()) {
  setState('mismatch');
  // Error tracking capture
} else {
  setState('verified');
}

// In a useEffect that watches wsWinner — cross-validate against pending chain result
useEffect(() => {
  if (!wsWinner) return;
  pendingWsWinnerRef.current = wsWinner;
  const chain = pendingChainResultRef.current;
  if (!chain) return;
  setState(
    chain.winner.toLowerCase() === wsWinner.toLowerCase() ? 'verified' : 'mismatch',
  );
}, [wsWinner]);
```

---

## 4. Manual Polling Fallback (wagmi#3883)

`useWatchContractEvent` can silently miss events when combined with other watched hooks
(known issue: <https://github.com/wevm/wagmi/issues/3883>). Add a 10s fallback that polls
`getContractEvents` directly:

```typescript
import { useEffect } from 'react';
import { usePublicClient } from 'wagmi';

const publicClient = usePublicClient({ chainId: CHAIN_ID });

useEffect(() => {
  if (state === 'verified' || state === 'mismatch') return;
  if (!duelId || !publicClient) return;

  const timer = setTimeout(async () => {
    if (state === 'verified' || state === 'mismatch') return;

    const logs = await publicClient.getContractEvents({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      eventName: 'DuelResolved',
      args: { duelId },
      // Post-L2 hardfork: query from finalized to avoid reorg surprises
      fromBlock: 'latest',
      toBlock: 'latest',
    });

    if (logs.length > 0) {
      // Reuse onLogs logic — extract handler to a separate function for reuse
    }
  }, 10_000);

  return () => clearTimeout(timer);
}, [state, duelId, publicClient]);
```

**Why `getContractEvents` and not `getLogs`:** ABI-typed event args (no manual `decodeEventLog`).

---

## 5. Block Confirmation Counter (verified → finalized)

`finalized` is implemented in the production hook (grv-04). Post-Ronin L2 hardfork (2026-05-12),
block times are 100-200ms, so 3-confirmation counters (~300-600ms) are not user-meaningful. Use
viem `blockTag: 'safe'` or `'finalized'` instead of counting raw blocks — the production hook
currently omits the explicit `blockTag` argument (rule `game-result-verification/safe-blocktag`
flags it).

```typescript
import { useBlockNumber } from 'wagmi';

const { data: safeBlock } = useBlockNumber({
  watch: true,
  chainId: CHAIN_ID,
  blockTag: 'safe', // post-L2: ~12s confirmation horizon
});

useEffect(() => {
  if (state !== 'verified' || !verifiedResult) return;
  // Compare event blockNumber (capture via log.blockNumber) against safeBlock
  // Transition to 'finalized' once event block <= safeBlock
}, [safeBlock, state, verifiedResult]);
```

See `on-chain-event-listener` skill for the full L2 finality model.

---

## 6. Tab-Close Recovery (sessionStorage)

Persist hook state when tab closes mid-VRF and rehydrate on mount. Implemented in production
(grv-03, 60s TTL). Always re-query the chain on rehydrate — the VRF may have resolved while the
tab was closed.

```typescript
// On state transition (in a useEffect watching state)
useEffect(() => {
  if (!duelId) return;
  if (state === 'pending') return;
  sessionStorage.setItem(`duel:${duelId}`, JSON.stringify({
    duelId: duelId.toString(),
    state,
    wsWinner,
    timestamp: Date.now(),
  }));
}, [state, duelId, wsWinner]);

// On mount — restore + force chain query
useEffect(() => {
  if (!duelId || !publicClient) return;
  const saved = sessionStorage.getItem(`duel:${duelId}`);
  if (!saved) return;
  const parsed = JSON.parse(saved);
  if (Date.now() - parsed.timestamp > 60_000) {
    sessionStorage.removeItem(`duel:${duelId}`);
    return;
  }
  // Fire getContractEvents with args.duelId to catch a resolved-while-away event
}, [duelId, publicClient]);
```

Cleanup: remove the entry once `state === 'verified'` or `'mismatch'`.
