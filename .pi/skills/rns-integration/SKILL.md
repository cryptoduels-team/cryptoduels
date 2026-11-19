---
name: rns-integration
description: >-
  Ronin Name Service (RNS) integration — display .ron names instead of
  truncated addresses in lobby and duel screens. useRnsName/useRnsAddress
  hooks bundled natively in tanto-widget v0.0.5+, con chainId,
  graceful fallback on resolution failure, RNS contract addresses,
  batch resolution via useReadContracts, caching strategy (staleTime largo),
  input field resolution with debounce, duel screen pattern (alice.ron vs 0xdef...123),
  identity anti-pattern, tanto-widget embedded widget y modal control,
  Ronin Stash migration de Waypoint (plazo 2026-09-30 ya vencido), .ron.id ENS cross-chain bridge,
  OP Stack post-L2 status, project wrapper hooks, useRnsAddress devuelve ownerOf del NFT (no el
  registro addr()), resolver address sin codigo en rns.ts.
  Triggers on RNS, .ron, name resolution, useRnsName, useRnsAddress,
  display name, address display, Ronin Name Service, batch resolution,
  PlayerName, player address, chainId, RNS_RESOLVER_ADDRESSES,
  tanto-widget, TantoEmbeddedWidget, useTantoModal.
trigger: "cuando se muestra un address de jugador en la UI"
scope: web3
auto_invoke:
  - "Displaying player addresses in lobby or duel screens"
  - "Resolving .ron names from addresses"
  - "Formatting wallet addresses for display"
  - "Input fields accepting Ronin addresses or .ron names"
  - "Batch resolving names for player lists or leaderboards"
  - "Using tanto-widget RNS hooks"
  - "TantoEmbeddedWidget embedder pattern"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/lobby/**"
    - "**/duels/**"
    - "**/*Address*"
    - "**/*Player*"
    - "**/*Rns*"
    - "**/*rns*"
  priority: 60
  updated: "2026-11-17"
  verified: "2026-11-17"
---

# RNS Integration Skill

> **Consecuencia práctica (verificado 2026-11-17).** `@sky-mavis/tanto-widget` queda en `^0.0.5`, que es además la última versión **en npm**: lo exclusivo de 0.0.6 (multi-injected provider discovery) no está disponible vía paquete. `viem` está pinzado exacto en `2.57.16` **sin caret** — cada subida es un PR revisado, nunca efecto de un `pnpm install`. Waypoint → Stash: plazo vencido, asume migración hecha. Evidencia, URLs y estado de cada versión: [`references/versions.md`](references/versions.md).

## 1. What is RNS

Ronin Name Service (.ron) resuelve direcciones Ronin a nombres legibles. Hooks bundled en tanto-widget v0.0.5+.

---

## 2. Hooks from tanto-widget — what they actually do

Leído del tarball publicado `tanto-widget@0.0.5` (`dist/mjs/hooks/useRnsName.mjs`, `useRnsAddress.mjs`), no de la prosa de los docs:

| Hook | On-chain call | Contract | Returns |
|---|---|---|---|
| `useRnsName({ address, chainId? })` | `name(namehash("<addr>.addr.reverse"))` | `RNS_PUBLIC_RESOLVER_ADDRESS[chainId]` | raw `useReadContract` result; `alice.ron` o `null` |
| `useRnsAddress({ name, chainId? })` | `ownerOf(namehash(name))` | `RNS_UNIFIED_ADDRESS[chainId]` | el **dueño del NFT**, NO el registro `addr()` del resolver |

Cuatro hechos que cambian cómo se usan:

1. **Ambos hooks fijan `query: { staleTime: Infinity }`.** Ese `Infinity` es de la librería, no tuyo — y es la razón de que un nombre transferido o expirado siga renderizando el valor viejo hasta invalidar la query, y de que toda pantalla que mueve fondos deba releer en vivo (references §17, regla 8).
2. **`chainId` es opcional en la librería, obligatorio en el repo.** El cuerpo es `targetChainId ?? useChainId()`; sin entrada de resolver para la chain conectada `contractAddress` queda `undefined` y el nombre es `null` silencioso. Pasa siempre `chainId: CHAIN_ID`.
3. **El widget trae su propia tabla de resolvers** (`RNS_PUBLIC_RESOLVER_ADDRESS`, `RNS_UNIFIED_ADDRESS`, `RNS_NAME_ABI`) con las direcciones correctas, importable de la subpath `constants` (`@sky-mavis/tanto-widget/constants`, según el `exports` del paquete). Útil para dejar de hardcodear (§6); pesa contra pinchar una pre-1.0 en subpaths.
4. **`useRnsAddress` es owner-based.** Un dominio en venta (el escrow tiene el NFT) resuelve a la escrow, no a la wallet que puso el record. Por eso el `RnsAddressInput` real usa `useReadContract` + `addr(bytes32)` de `shared/lib/rns.ts` — mantenlo así.

---

## 3. Caching Strategy

RNS names change very infrequently — a domain transfer or expiry is a rare event. This justifies an aggressive cache policy, but not an infinite one.

```typescript
// apps/web/src/shared/lib/query-client.ts
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 60 * 24, // 24 h — los nombres expiran (gracia de 90 días) o se transfieren
      gcTime: 1000 * 60 * 60 * 24 * 7, // 7 días en memoria
    },
  },
});
```

**24 h y no `Infinity`:** `Infinity` enseña nombres obsoletos a quien vendió o dejó vencer su dominio; 24 h detecta una transferencia en un día sin RPC de más.

**No añadas una segunda capa de cache** (localStorage ni similar): el cache de TanStack Query + estos TTL bastan, y una segunda capa introduce desync.

> **TanStack Query 5.102 — métodos imperativos de cache deprecados** (https://github.com/TanStack/query/blob/main/packages/query-core/CHANGELOG.md, PR https://github.com/TanStack/query/pull/10658): `fetchQuery`, `prefetchQuery`, `ensureQueryData` y sus gemelos `*InfiniteQuery` se sustituyen por `queryClient.query(options)` / `queryClient.infiniteQuery(options)` y se eliminan en el próximo major. Para RNS: el prefetch de nombres del lobby usa `queryClient.query({ queryKey, queryFn })` — **no** `{ staleTime: 'static' }`, que es la ortografía moderna de "nunca stale" (`StaleTime = number | 'static'`, https://github.com/TanStack/query/blob/main/packages/query-core/src/types.ts) y reintroduce justo el bug que la regla de 24 h evita. `cacheTime` → `gcTime` es rename sin cambio de semántica. Las claves de tipo array siguen beneficiándose del fix de `partialMatchKey` (https://github.com/TanStack/query/pull/11084).

> **Quién posee la regla de 24 h:** los hooks del widget fijan `Infinity` (§2). El `staleTimes.rns` de `apps/web/src/shared/lib/query-options.ts` gobierna las queries que escribes tú — `useBatchRnsNames` y `RnsAddressInput`.

## 4. Display Pattern — PlayerName Component

Reusable component: show `.ron` if resolved, fall back to truncated address. Never block render on resolution.

```typescript
// apps/web/src/shared/ui/PlayerName.tsx
'use client';

import { useRnsName } from '@sky-mavis/tanto-widget';
import { m } from 'motion/react';
import { truncateAddress } from '@/shared/lib/format';
import { CHAIN_ID } from '@/contracts/addresses';

export function PlayerName({ address, className }: { address: string; className?: string }) {
  const { data: rnsName, isLoading } = useRnsName({ address: address as `0x${string}`, chainId: CHAIN_ID });

  return (
    <span className={className} title={address}>
      {isLoading && !rnsName ? (
        // Skeleton con Framer Motion, no CSS animate-pulse (GGA rule D4)
        <m.span
          className="inline-block"
          animate={{ opacity: [0.4, 0.8, 0.4] }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        >
          {truncateAddress(address)}
        </m.span>
      ) : (
        rnsName || truncateAddress(address)
      )}
    </span>
  );
}
```

Uso en lobby o pantalla de duelo: `<PlayerName address={player.address} className="font-mono text-sm" />`.

## 5. Duel Screen Pattern

The most common CryptoDuels use case: both players side by side, one with a `.ron` name, the other without.

```tsx
// apps/web/src/duels/components/DuelHeader.tsx
export function DuelHeader({ player1, player2 }: { player1: `0x${string}`; player2: `0x${string}` }) {
  return (
    <div className="flex items-center gap-3 font-mono text-sm">
      <PlayerName address={player1} />
      <span className="text-muted-foreground">vs</span>
      <PlayerName address={player2} />
    </div>
  );
}
// "alice.ron vs 0xdef...123" · "0xabc...456 vs 0xdef...123" · "alice.ron vs bob.ron"
```

**Regla:** nunca solo nombres `.ron` sin fallback de address. Un jugador sin nombre registrado ve el address truncado, nunca un blanco ni un estado de error.

## 6. Batch Resolution — Player Lists

For lobby player lists and leaderboards where you need to resolve many addresses at once, use `useReadContracts` (Wagmi v2) directly against the Public Resolver. This batches all calls into a single multicall, avoiding N individual RPC requests.

```typescript
// apps/web/src/shared/hooks/useBatchRnsNames.ts
'use client';

import { type Address, namehash } from 'viem';
import { useReadContracts } from 'wagmi';
import { truncateAddress } from '@/shared/lib/format';

// RNS Public Resolver ABI — minimal subset for name() lookup.
// Inline instead of importing from tanto-widget internals (not re-exported).
const RNS_NAME_ABI = [
  {
    inputs: [{ internalType: 'bytes32', name: 'node', type: 'bytes32' }],
    name: 'name',
    outputs: [{ internalType: 'string', name: '', type: 'string' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;

// RNS Public Resolver address per chain — MUST have code on-chain.
// Imported from packages/shared/src/constants/addresses.ts (repo invariant) in real code.
const RNS_RESOLVER_ADDRESSES: Record<number, Address> = {
  2020: '0xadb077d236d9e81fb24b96ae9cb8089ab9942d48', // Ronin Mainnet
  202601: '0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6', // Saigon Testnet
};

interface UseBatchRnsNamesOptions {
  addresses: string[];
  chainId?: number; // Default: 2020 (Ronin Mainnet)
}

interface RnsNameResult {
  address: string;
  name: string | null;
  isLoading: boolean;
  isError: boolean; // true when the contract read failed (RPC error, revert, network)
}

/**
 * Batch resolve multiple wallet addresses to their RNS names (.ron).
 * Returns an array of RnsNameResult (one per input address).
 * Falls back to truncated addresses on failure.
 *
 * @security RNS names are transferable NFTs — NEVER use as stable player identity.
 */
export function useBatchRnsNames({
  addresses,
  chainId = 2020,
}: UseBatchRnsNamesOptions): RnsNameResult[] {
  const resolverAddress = RNS_RESOLVER_ADDRESSES[chainId];

  const contracts = addresses.map((address) => ({
    address: resolverAddress,
    abi: RNS_NAME_ABI,
    functionName: 'name' as const,
    args: [namehash(`${address.toLowerCase().slice(2)}.addr.reverse`)] as const,
    chainId,
  }));

  const { data, isLoading } = useReadContracts({ contracts });

  return addresses.map((address, index) => {
    const result = data?.[index];
    const rnsName = result?.status === 'success' ? result.result : null;
    const isError = result?.status === 'failure' || (data === undefined && !isLoading);

    return { address, name: rnsName || null, isLoading, isError };
  });
}

/**
 * Format a batch RNS result for display.
 * Returns the .ron name if available, otherwise truncated address.
 */
export function formatRnsDisplay(result: RnsNameResult): string {
  return result.name || truncateAddress(result.address);
}
```

Usage in lobby list:

```typescript
// apps/web/src/lobby/components/PlayerList.tsx
'use client';

import { useBatchRnsNames, formatRnsDisplay } from '@/shared/hooks/useBatchRnsNames';

interface PlayerListProps {
  players: { address: string; joinedAt: number }[];
}

export function PlayerList({ players }: PlayerListProps) {
  const addresses = players.map((p) => p.address);
  const results = useBatchRnsNames({ addresses });

  return (
    <ul>
      {players.map((player) => {
        const result = results.find((r) => r.address === player.address);
        return (
          <li key={player.address} title={player.address}>
            <span className="font-mono text-sm">
              {result ? formatRnsDisplay(result) : player.address}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
```

> **Wagmi multicall #4856 (nov 2025):** `useReadContracts` puede agregar una sola llamada aunque el batching esté activo. Si ves N RPC en vez de un multicall, comprueba el fix en la versión de wagmi instalada (https://github.com/wevm/wagmi/issues/4856). tanto-widget exige `wagmi: 2.x`; latest v2 = 2.19.5.

> **Public Resolver sin código — RESUELTO (2026-11-17).** `apps/web/src/shared/lib/rns.ts` exporta `0xa4cb3a487894c9a4b52f9a464067dba5b61c574e` para ambas chains y esa dirección **no tiene código** (`eth_getCode` → `0x` en Ronin y Saigon), mientras que el resolver documentado sí lo tiene (§10). Hasta corregir la tabla, `useBatchRnsNames` y `RnsAddressInput` nunca decodifican un nombre — fallback silencioso al address truncado con `isError: true` — y `useRnsName` sigue funcionando porque el widget usa su propia tabla. Se arregla la tabla, nunca los call sites: los valores van en `packages/shared/src/constants/addresses.ts` (invariante de repo; hoy sin entradas RNS) y `apps/web/src/contracts/addresses.ts` es el espejo tipado. En escala: un round-trip Multicall3 por lista de jugadores vs N fallos contra un endpoint público con rate limit (Multicall3 declarado en la chain `ronin` de viem: https://github.com/wevm/viem/blob/main/src/chains/definitions/ronin.ts).

## 7. viem — pin exacto y frescura de las lecturas RNS

**Pin:** `viem: "2.57.16"` exacto, sin caret, en `package.json` raíz y en `apps/web/package.json`; latest v2 = **2.58.0** (2026-11-17). Sin caret la resolución la fija el lockfile: cada subida es un bump explícito y revisado, no efecto colateral de `pnpm install`. Detalle de 2.58.0 / 2.57.18 en [`references/versions.md`](references/versions.md); lo que toca el camino RNS:

- **Caches acotados** (`withCache`, cache EIP-1559 de `prepareTransactionRequest`): antes crecían una entrada por cliente — fuga lenta en una pestaña de juego abierta horas.
- **`decodeAbiParameters`** limita `bytes`/`string` a 32× el tamaño del input desde 2.57.18 (`AbiDecodingSizeLimitExceededError`): aplica al `string` que devuelve `name()` (https://github.com/wevm/viem/releases/tag/viem@2.57.18).

**Frescura (corrige una creencia anterior de esta skill):** el cache de block number es `min(pollingInterval, blockTime / 2)` y, si la chain no declara `blockTime`, viem asume `12_000` ms (`const blockTime = chain?.blockTime ?? 12_000`, https://github.com/wevm/viem/blob/main/src/clients/createClient.ts). La chain `ronin` de viem **no** declara `blockTime` (https://github.com/wevm/viem/blob/main/src/chains/definitions/ronin.ts), así que con el `pollingInterval` por defecto (4 s) el block number se cachea **4 s** — no "~100 ms". Ronin produce un bloque cada ~2 s (https://docs.roninchain.com/developers/network/) y los Flashblocks pre-confirman cada ~250 ms por el tag `pending`, pre-confirmación que puede desaparecer en un reorg (https://docs.roninchain.com/developers/network/flashblocks). Por eso **nunca resuelvas nombres con `blockTag: 'pending'`**: un `.ron` se lee con estado confirmado; `pending` solo sirve para señales de UX, no para decidir a quién mandas USDC.

### Breaking changes ya dentro del rango (2.57.x, ya en uso)

1. **Entry points modulares eliminadas** (`viem/abi`, `viem/contract`, `viem/public`, `viem/test`, `viem/wallet` → importar de `viem` direct; https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx). El código ya importa de `viem` direct (`namehash`, `isAddress`, `type Address`); un import modular nuevo rompe en CI, no en runtime.
2. **`logIndex` / `transactionIndex` son `number`, no `bigint`** en `Log` y `TransactionReceipt`. La integración RNS no los usa, pero `logIndex + 1n` al parsear `DuelResolved`/`Withdrawn` es un error de tipos.

### Reglas de bump

- Subir de versión es un PR propio: `pnpm install` regenera el lockfile y CI `--frozen-lockfile` arbitra.
- Antes de subir: comprobar imports `viem/*`, aritmética BigInt en `logIndex`/`transactionIndex`, y leer las notas de 2.57.18 y 2.58.0 (las que tocan este camino).
- No adoptar `3.0.0-next.x`: sigue en prerelease y tanto-widget exige `viem: 2.x` como peer dep.

## 8. Input Resolution Pattern — RnsAddressInput

Campos donde el usuario escribe un `.ron` o un hex: resolver solo cuando aparece el TLD `.ron` o 0.2-1.0 s después de dejar de teclear. El componente completo está en [`references/rns-address-input.md`](references/rns-address-input.md); lo que no se negocia:

- **Máquina de estados** `idle → resolving → resolved | error`, con `aria-live="polite"` mientras resuelve y `role="alert"` en error. Un hex válido (`/^0x[0-9a-fA-F]{40}$/`) pasa directo sin tocar la red.
- **Resolución forward con el resolver `addr(bytes32)`** (`useReadContract` + `RNS_ADDR_ABI` de `shared/lib/rns.ts`), **no** con `useRnsAddress`: ese hook devuelve `ownerOf` del NFT (§2). El ejemplo de la referencia usa `useRnsAddress` por brevedad.
- **El resultado es una sugerencia, nunca prueba de propiedad**: confirma contra el address que el usuario ve antes de mover USDC.

## Reference material

- [`references/versions.md`](references/versions.md) — evidencia y URLs de cada versión citada (tanto-widget 0.0.5/0.0.6, viem 2.57.16/2.58.0, wagmi, TanStack Query, Waypoint → Stash).
- [`references/rns-address-input.md`](references/rns-address-input.md) — componente `RnsAddressInput` completo.
- [`references/8-truncation-helper.md`](references/8-truncation-helper.md) — §8 Truncation Helper, §9 Where to Use, §10 Contract Addresses, §11 Post-L2 Status, §12 Identity Anti-Pattern, §13 Reverse Resolution & Avatar Records, §14 Waypoint → Stash, §15 Gotchas, §16 Multi-Injected Discovery, §17 Sky Mavis Frontend Guidelines, §18 Reference Map.
