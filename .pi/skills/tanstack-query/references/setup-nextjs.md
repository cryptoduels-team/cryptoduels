# TanStack Query — Next.js 16 App Router Setup

Código de referencia que ya vive en el repo. Copiado íntegro de SKILL.md: no es procedimiento de decisión, es el estado esperado de los archivos.

Archivos reales: `apps/web/src/shared/lib/query-client.ts`, `apps/web/src/shared/lib/get-query-client.ts`, `apps/web/src/shared/providers/QueryProvider.tsx`, `apps/web/src/shared/lib/query-keys.ts`.

Load when: creando un `QueryClient`, montando el provider, o añadiendo keys nuevas.

---

### Singleton QueryClient

En el repo esto ya vive en `apps/web/src/shared/lib/query-client.ts` (defaults + singleton) y
`apps/web/src/shared/lib/get-query-client.ts` (variante por request con `cache()` de React).

```ts
// apps/web/src/shared/lib/query-client.ts
import type { DefaultOptions } from "@tanstack/react-query";
import { QueryClient } from "@tanstack/react-query";

export const DEFAULT_QUERY_OPTIONS: DefaultOptions = {
  queries: {
    staleTime: 60_000,
    // v5 renombro cacheTime -> gcTime. cacheTime ya no existe: se ignora en silencio.
    gcTime: 5 * 60_000,
    retry: 2,
    refetchOnWindowFocus: false,
  },
};

export function makeQueryClient(
  { defaultOptions }: { defaultOptions?: DefaultOptions } = {},
): QueryClient {
  return new QueryClient({ defaultOptions: defaultOptions ?? DEFAULT_QUERY_OPTIONS });
}
```

> **Rename v5**: `cacheTime` → `gcTime` ([guia de migracion](https://raw.githubusercontent.com/TanStack/query/main/docs/framework/react/guides/migrating-to-v5.md)). Pasar `cacheTime` en v5 no falla: TS lo rechaza si el objeto está tipado, y en runtime se ignora, así que el GC queda en el default de 5 min sin que nadie lo note.
>
> `environmentManager.isServer()` (v5.101+) sigue siendo la vía pública en lugar de `typeof window === "undefined"`; `isServer` continúa exportado pero es el alias legacy (verificado en `query-core@5.108.0`).

### Provider

```tsx
// apps/web/src/shared/providers/QueryProvider.tsx  (ya existe asi)
"use client";
import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { getQueryClient } from "@/shared/lib/query-client"; // singleton de navegador

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      {process.env.NODE_ENV === "development" && <ReactQueryDevtools initialIsOpen={false} />}
    </QueryClientProvider>
  );
}
```


---

## Query Key Factory

```ts
// apps/web/src/shared/lib/query-keys.ts  (alias: @/shared/lib/query-keys)
export const queryKeys = {
  wallet: {
    all: ["wallet"] as const,
    balance: (address: string) => ["wallet", "balance", address] as const,
    escrow: (address: string) => ["wallet", "escrow", address] as const,
  },
  duels: {
    all: ["duels"] as const,
    active: (address: string) => ["duels", "active", address] as const,
    detail: (duelId: string) => ["duels", "detail", duelId] as const,
  },
  config: {
    feeTiers: () => ["config", "fee-tiers"] as const,
  },
} as const;
```
