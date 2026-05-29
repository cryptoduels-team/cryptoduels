# Caching Examples — Frontend Layer (TanStack Query)

Full TypeScript implementations for the frontend cache layer.
Código del Worker layer en `caching-examples.md`.

---

## Frontend Layer

### query-client.ts

```typescript
// apps/web/src/lib/query-client.ts
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      gcTime: 1000 * 60 * 5,    // 5 min inactive → GC
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});
```

---

### query-keys.ts

```typescript
// apps/web/src/lib/query-keys.ts
export const queryKeys = {
  balance: (address: string) => ["balance", address.toLowerCase()] as const,
  inDuel:  (address: string) => ["inDuel",  address.toLowerCase()] as const,
  rns:     (address: string) => ["rns",     address.toLowerCase()] as const,
  tiers:   ()                => ["tiers"]                          as const,
};

// staleTime constants — co-locate with keys to avoid drift
export const STALE = {
  BALANCE_MS:  5_000,           // L2 block ~3s; 5s acceptable for UI display
  IN_DUEL_MS:  5_000,
  RNS_MS:      86_400_000,      // 24h — RNS changes are rare
  TIERS_MS:    60_000,          // 1 min — governance changes are infrequent
} as const;
```

---

### use-balance-invalidation.ts

```typescript
// apps/web/src/domains/wallet/hooks/use-balance-invalidation.ts
"use client";
import { useWatchContractEvent } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { vaultAbi } from "@cryptoduels/shared/src/abi/vault";
import { queryKeys } from "@/lib/query-keys";

const VAULT_ADDRESS = process.env.NEXT_PUBLIC_VAULT_ADDRESS as `0x${string}`;

/** Mount in a top-level layout component to maintain a persistent event subscription. */
export function useBalanceInvalidation() {
  const queryClient = useQueryClient();

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Deposited",
    onLogs: (logs) => {
      for (const log of logs) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.balance(log.args.player as string),
        });
      }
    },
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "Withdrawn",
    onLogs: (logs) => {
      for (const log of logs) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.balance(log.args.player as string),
        });
      }
    },
  });

  useWatchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    eventName: "DuelResolved",
    onLogs: (logs) => {
      for (const log of logs) {
        const winner = log.args.winner as string;
        const loser  = log.args.loser  as string;
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(winner) });
        queryClient.invalidateQueries({ queryKey: queryKeys.balance(loser)  });
        queryClient.invalidateQueries({ queryKey: queryKeys.inDuel(winner)  });
        queryClient.invalidateQueries({ queryKey: queryKeys.inDuel(loser)   });
      }
    },
  });
}
```

---

### use-player-balance.ts

```typescript
// apps/web/src/domains/wallet/hooks/use-player-balance.ts
"use client";
import { useQuery } from "@tanstack/react-query";
import { queryKeys, STALE } from "@/lib/query-keys";

export function usePlayerBalance(address: `0x${string}` | undefined) {
  return useQuery({
    queryKey:  queryKeys.balance(address ?? ""),
    queryFn:   () => fetchBalanceFromWorkerAPI(address!),
    staleTime: STALE.BALANCE_MS,
    enabled:   !!address,
  });
}

async function fetchBalanceFromWorkerAPI(address: string): Promise<bigint> {
  const res = await fetch(`/api/balance/${address.toLowerCase()}`);
  if (!res.ok) throw new Error("Failed to fetch balance");
  const { balance } = await res.json() as { balance: string };
  return BigInt(balance);
}
```

---

> **Reliability note (2026)**: viem `watchContractEvent` / wagmi `useWatchContractEvent` may silently drop events on filter regeneration loops or WebSocket death. Both layers (TanStack Query staleTime + Redis TTL) act as safety nets for missed invalidations. Never rely solely on event-driven invalidation for correctness.
