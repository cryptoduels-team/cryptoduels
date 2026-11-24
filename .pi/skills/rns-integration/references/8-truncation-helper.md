# rns-integration — reference material

## 8. Truncation Helper

```typescript
// apps/web/src/shared/lib/format.ts
export function truncateAddress(address: string): string {
  if (!address || address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
// "0xbd4b...0ab5"
```

> In CryptoDuels, `truncateAddress` lives in `@/shared/lib/format` (shared package), NOT in wallet-specific utils.

## 9. Where to Use in CryptoDuels

| Screen | Location | Hook / Component |
|--------|-----------|-----------------|
| Lobby player list | Each queued player — batch resolve | `useRnsNames([...addresses])` |
| Duel screen header | player1 vs player2 | `<DuelHeader player1={...} player2={...} />` |
| Duel card | Individual player display | `<PlayerName address={...} />` |
| Result screen | Winner announcement | `<PlayerName address={winner} />` |
| Leaderboard | Each row — batch resolve | `useRnsNames([...addresses])` |
| Wallet profile / header | Connected account display | `rns` from `TantoConnectButton` |
| Send/transfer input | Address or .ron name entry | `<RnsAddressInput onResolve={...} />` |

**Rule of thumb:** Single address on screen → `useRnsName` (via `<PlayerName>`). Multiple addresses in a list → `useRnsNames` batch hook.

## 10. Contract Addresses

Verified post-L2 hardfork (May 12 2026). **No changes — same addresses as pre-L2.** RNS contract state was preserved via state snapshot. Source: https://docs.skymavis.com/ronin/rns/reference/deployments

| Contract | Mainnet | Saigon Testnet |
|----------|---------|---------------|
| RNS Unified (Registry + Registrar) | `0x67c409dab0ee741a1b1be874bd1333234cfdbf44` | `0xf0c99c9677eda0d13291c093b27e6512e4acdf83` |
| Public Resolver | `0xadb077d236d9e81fb24b96ae9cb8089ab9942d48` | `0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6` |
| RNS Reverse Registrar | `0xb8618a73cc08d2c4097d5c0e0f32fa4af4547e2f` | `0x0cc07f120dffdf507a6e983c54bcb402fc6bf716` |
| RON Registrar Controller | `0x662852853614cbbb5d04bf2e29955b97e3c50b69` | `0x512699b52ac2dc2b2ad505d9f29dcdad078fa799` |
| RNS Auction | `0xd55e6d80aea1ff4650bc952c1653ab3cf1b940a9` | `0xb962edded164f55d136e491a3022246815e1b5a8` |
| Name Checker | `0x486334ab27ffdc989fd6cbaf44e711ffa80a7bc2` | `0xbc07dfda8f91aae03141b98278cb2321e36ec2f3` |
| RNS Domain Price | `0x2bdc555a87db9207e5d175f0c12b237736181675` | `0x51caf51678f469e9dd4c878a7b0cebebbd4a4ab5` |

> **✅ Public Resolver sin código — corregido (2026-11-17 detectado, 2026-11-24 verificado).** Históricamente `apps/web/src/shared/lib/rns.ts` hardcodeaba `0xa4cb3a487894c9a4b52f9a464067dba5b61c574e` en ambas redes (devolvía `0x` en `eth_getCode`); hoy importa de las columnas de esta tabla vía el SSOT `@cryptoduels/shared/constants/addresses` (`rnsResolver`), que coinciden con las que embarca el widget (`RNS_PUBLIC_RESOLVER_ADDRESS` del tarball 0.0.5). Consecuencias y detección: SKILL.md §6.

For CryptoDuels MVP we only read from **RNS Unified** + **Public Resolver** (via tanto-widget hooks and the batch `useBatchRnsNames` hook). The other contracts are listed for completeness — useful if you ever need to register, auction, or query domain prices/availability programmatically.

### rnsjs library (non-React fallback)

`@roninnetwork/rnsjs` v0.2.3 is ethers-based and has NOT been updated since 2024. Use only outside React context (e.g. backend scripts, CLI tools). In React, ALWAYS prefer tanto-widget hooks. Source: https://github.com/r0quin/rnsjs

```bash
pnpm add ethers @ethersproject/providers@5.7.2 @roninnetwork/rnsjs
```

```typescript
import { RNS } from '@roninnetwork/rnsjs';
import { JsonRpcProvider } from '@ethersproject/providers';

const provider = new JsonRpcProvider(providerUrl);
const rns = new RNS();
await rns.setProvider(provider, 2020); // 2020 mainnet / 202601 Saigon
const address = await rns.getAddr('jihoz.ron');          // forward
const { name } = await rns.getName('0xbd4b...0ab5');    // reverse
```

> Note: rnsjs import is `RNS` (not `RNSInstance`). The class name was corrected from earlier docs.

## 11. Post-L2 Status (May 12 2026)

Ronin migró a Ethereum L2 (OP Stack) en el bloque #55,577,490 el 12 may 2026. Estado RNS:

- **Direcciones sin cambios** — estado preservado por snapshot; la página de deployments sigue publicando la misma tabla (2026-11-17).
- **Los hooks de tanto-widget abstraen la migración**: si Sky Mavis apunta a nuevos RPC, los hooks siguen funcionando. El riesgo es un bump de una pre-1.0 sin leer el changelog.
- **Tiempo de bloque y frescura:** ~2 s por bloque; los Flashblocks pre-confirman ~250 ms solo bajo el tag `pending`, y esa pre-confirmación puede desaparecer en un reorg (https://docs.roninchain.com/developers/network/, https://docs.roninchain.com/developers/network/flashblocks). Resuelve nombres sobre estado confirmado. El cache de block number (4 s en la chain `ronin` de viem) y el `staleTime` de 24 h se explican en SKILL.md §7 y §3.
- **Action required:** verificar vía `id.roninchain.com` o llamando `name()` al Public Resolver correcto si sospechas un upgrade futuro de contrato; la página de deployments no publica fecha de revisión.

## 12. Identity Anti-Pattern — RNS is Cosmetic Only

**Critical rule: never use a `.ron` name as a source of trust or authentication.**

RNS names are NFTs — they can be transferred or sold. A player named `topplayer.ron` today might be someone else tomorrow. This matters for CryptoDuels:

| Safe use | Unsafe use |
|----------|-----------|
| Display `alice.ron` in the duel UI | Use `alice.ron` to look up stored player stats |
| Show name in lobby player list | Grant permissions or bonuses based on `.ron` name |
| Copy `.ron` name to clipboard for sharing | Identify a player by their `.ron` name in the database |
| Resolve forward: name → address for input convenience | Trust that a resolved address "belongs to" a name permanently |

**Rule:** The Ronin address (`0x...`) is the stable identity. `.ron` names are display labels. Store and reference players by address. Resolve the name at display time only.

## 13. Reverse Resolution & Avatar Records

### Reverse resolution

`useRnsName({ address })` IS reverse resolution, but not through the Reverse Registrar contract: the hook calls `name(namehash("<lowercase-address>.addr.reverse"))` directly on the Public Resolver (`dist/mjs/hooks/useRnsName.mjs` in `tanto-widget@0.0.5`). Users who have not set a primary name return `null`. Sky Mavis recommends setting the primary name on `id.roninchain.com`.

> **`staleTime: Infinity` is hardcoded in the hook.** A name that expires or is transferred keeps rendering the old value until that query entry is invalidated or GC'd. Acceptable in a lobby; not acceptable on a confirmation screen — re-read live there (§17, rule 8).

### Avatar / text records — gap in tanto-widget

RNS sigue ENSIP-12 (avatar como text record en el Public Resolver); el resolver soporta `text(node, key)`, incluido `avatar`. **Pero tanto-widget 0.0.5 solo expone `useRnsName` y `useRnsAddress`: no hay `useRnsAvatar`.**

- **MVP:** nada de avatares. `PlayerName` se queda en texto.
- **Post-MVP:** `useReadContract` contra el resolver con `text(namehash(name), 'avatar')`, verificando propiedad ENSIP-12 antes de renderizar; mejor esperar el hook de tanto-kit que montar namehash + gateway IPFS.

> **Hardening de viem si algún día implementas avatares (2026-11-17).** Desde 2.57.18 `getEnsAvatar` aplica 10 s de timeout a metadata e imagen y un tope de 10 MiB al cuerpo de la metadata (https://github.com/wevm/viem/releases/tag/viem@2.57.18); desde 2.57.15 toda petición a un gateway CCIP-Read usa el timeout del transport, tope de 10 MiB por respuesta, rechaza URLs no HTTP(S) (incluido `data:`) y limita 4 callbacks anidados, 4 batches locales, 256 peticiones a gateway y 16 concurrentes, con tope de 10 MiB al total por lookup desde 2.57.18 (https://github.com/wevm/viem/releases/tag/viem@2.57.15). Nada de esto toca el camino RNS actual (`name()`/`addr()` son `eth_call` sin CCIP-Read), pero marca el techo de coste: sin esos límites un tercero devolvía un body arbitrario y colgaba la pestaña.

## 14. Ronin Waypoint → Ronin Stash migration (deprecation)

**Critical: Ronin Waypoint is deprecated and replaced by Ronin Stash (powered by Privy).** Deadline: September 30 2026 (extended from Sep 16) — **already elapsed as of this verification (2026-11-17)**, i.e. treat the migration as done, not as a pending task. Source: https://x.com/TheRoninRadio/status/2091194686388232668

### Impact on CryptoDuels

- **Waypoint auth**: tanto-widget still supports Waypoint as a wallet option, but it is being phased out in favor of Ronin Stash. New onboarding flows should prefer Ronin Stash.
- **Keyless wallet config**: the `keylessWalletConfig` option in `getDefaultConfig` configures Waypoint. For Stash, follow the new Privy-based documentation.
- **Ronin Account also deprecated**: "The documentation for the Ronin Account will be deprecated soon." (https://docs.skymavis.com/mavis/ronin-account/overview)

### Migration portal

Users migrate assets via: https://wallet.roninchain.com/app/migrating

Steps: connect Waypoint → select Stash or RNS destination → select assets → migrate.

### for developers

- `TantoConnectButton` and `TantoEmbeddedWidget` support Ronin Stash out of the box via tanto-widget.
- No code changes required on CryptoDuels side unless you reference Waypoint-specific features.
- `waypointOrigin: 'https://waypoint.roninchain.com'` is the old config. Stash uses Privy's infrastructure.
- If using SIWE + Waypoint: check if SIWE provider also supports Stash or switch to Privy-based auth.

### Ronin Account deprecation

The Ronin Account SDK is also being deprecated. Source: https://docs.skymavis.com/mavis/ronin-account/overview

For new integrations, prefer tanto-widget + Stash over Ronin Account SDK.

## 15. Gotchas & Anti-Patterns

| Issue | Detail |
|-------|--------|
| chainId on hooks | Optional in the library (`targetChainId ?? useChainId()`), **required by project rule**: with no resolver entry for the connected chain the hook returns `undefined` → silent `null`. Always pass `CHAIN_ID` from `@/contracts/addresses`. |
| `useRnsName`/`useRnsAddress` cache forever | Both hardcode `query: { staleTime: Infinity }`. A transferred/expired name keeps rendering until invalidation. Fine for lobby, not for confirmations. |
| `useRnsAddress` = NFT owner, not the record | It calls `ownerOf(namehash(name))` on RNS Unified. A domain listed on a marketplace (escrow holds the NFT) resolves to the escrow. Use resolver `addr(bytes32)` for forward resolution. |
| Resolver address without code | **Corregido (verificado 2026-11-24).** `shared/lib/rns.ts` leía `0xa4cb3a48…` sin código y batch + input resolution fallaban en silencio. Ahora importa del SSOT `@cryptoduels/shared/constants/addresses` (`rnsResolver`, con código verificado en ambas redes, §10). No volver a hardcodear resolvers: SKILL.md §6. |
| Resolution is async | Never block render. Show truncated address immediately, update when resolved. |
| Saigon testnet RNS sparse | Few test accounts have .ron names — don't rely on it for testing flows. |
| TanStack Query caches per-hook | `useRnsName` is cached. Don't re-call it in loops — render a `<PlayerName>` per list item or use the batch hook. |
| Expired names return null | Names past the 90-day grace period return null. Never use `staleTime: Infinity`. |
| rnsjs is stale (v0.2.3, 2024) | Ethers-based, no updates in 2 years. In React, always use tanto-widget hooks. |
| Provider setup required | Hooks need `WagmiProvider` + `QueryClientProvider` + `TantoProvider`. |
| Not all addresses have .ron names | Most wallets won't. Always implement truncated address fallback. |
| `blockTag: 'pending'` | Flashblocks pre-confirmations (~250 ms) are provisional and can vanish in a reorg. Resolve names on confirmed state (https://docs.roninchain.com/developers/network/flashblocks). |
| tanto-widget 0.0.6 not on npm | npm `latest` = 0.0.5; 0.0.6 es release solo de GitHub (6 feb 2026) cuyo único commit es el fix del chainId de Saigon (PR #72) — el pin `^0.0.5` no pierde features. Pre-1.0: revisar changelog al subir. Evidencia: `references/versions.md`. |
| viem pinned exact | `2.57.16` en raíz + `apps/web` (sin caret). Imports de `viem` direct; `logIndex`/`transactionIndex` son `number`; v3 sigue en prerelease, no adoptar. Detalle: SKILL.md §7. |
| Ronin Waypoint deprecated | Reemplazado por Ronin Stash (Privy); plazo 30 sep 2026 ya vencido (§14). |
| Reverse node casing is exact | Batch hook: `namehash("{address_no_0x_lowercase}.addr.reverse")` — uppercase causes silent null. |
| Blocking render on RNS | UX freezes. Show address first, swap to name when ready. |
| Un-checksummed addresses | May fail silently. Use `getAddress()` from viem to normalize before passing to hooks. |
| .ron name as stable identity | Names are transferable NFTs — NOT a stable identity. Store players by address; resolve at display time only. |
| Mixing per-item + batch hooks in same list | Causes duplicate RPC calls and cache fragmentation. Pick one pattern per list. |
| `staleTime: Infinity` (your queries) | Los nombres expiran: usa el `staleTime` de 24 h. En v5 `'static'` es el mismo error con otra ortografía. |
| `npm install` instead of `pnpm add` | Project uses pnpm exclusively. |
| Wagmi v3 connectors separated | wagmi v3+ makes connectors peer deps via `@wagmi/connectors` (BREAKING). tanto-widget still depends on wagmi 2.x — CryptoDuels stays on v2. If upgrading, explicitly install needed connectors. |

## 16. Multi-Injected Provider Discovery

tanto-widget supports multi-injected provider discovery (detecting multiple wallets like MetaMask + Ronin Wallet), but for CryptoDuels it is recommended to disable it:

```typescript
import { getDefaultConfig } from '@sky-mavis/tanto-widget';

const config = getDefaultConfig({
  // ... other config
  multiInjectedProviderDiscovery: false, // Recommended for CryptoDuels
});
```

Disabling prevents Wagmi from choosing between the Ronin Wallet injected provider and other providers, which can cause unexpected chain switching or connection failures. Source: https://github.com/skymavis/tanto-kit

## 17. Sky Mavis Frontend Guidelines (Official)

Per the official RNS frontend design guidelines (https://docs.skymavis.com/ronin/rns/reference/frontend-guidelines):

1. **Replace addresses with RNS names** — wherever a Ronin address appears, show the .ron name if available.
2. **Input field resolution** — allow users to enter `.ron` names in any address input. Wait until the user types the `.ron` TLD or 0.2-1.0s after typing stops before resolving.
3. **Always show full address** — via tooltip, expandable section, or copy button. The .ron name supplements but never fully replaces the address.
4. **Graceful degradation** — if resolution fails or no name exists, display the truncated address without error states.
5. **Display domain tier** (NEW) — associate the RNS name with its tier (3-char = Tier 1, 4-char = Tier 2, 5+ char = Tier 3) when displaying the name. This gives users context about domain value.
6. **Hover-to-expand truncated names** (NEW) — RNS names can be long. Truncate with a tooltip or hover overlay to reveal the full name.
7. **Show RNS name + Ronin address together** (NEW) — in high-risk contexts (confirmations, transfers, known user profiles), display both `.ron` name AND truncated address. In browsing contexts (leaderboards, lobby lists), RNS name alone is acceptable.
8. **Cache + live resolution balance** (NEW) — for non-risky browsing, use cached resolutions. For risky actions (confirming a recipient, transferring funds), perform a live resolution against the registry to get the latest state.
9. **Cache strategy** — optimistic UI can safely display cached names for browsing, but perform live resolution before any fund-moving action. Names can change (transfers, expiry) without on-chain tracking.

## 18. Reference Map

Versiones y changelogs (tanto-widget, viem, TanStack Query): ver [`versions.md`](versions.md).

| Resource | Link |
|----------|------|
| Tanto Widget docs | https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget |
| tanto-kit GitHub | https://github.com/skymavis/tanto-kit/tree/main/packages/widget |
| RNS overview | https://docs.skymavis.com/ronin/rns |
| RNS product docs (vigentes, actualizadas 2026-05-12; register/manage/trade/faq) | https://docs.roninchain.com/apps/rns |
| RNS integration guide | https://docs.skymavis.com/ronin/rns/guides/integrate-rns |
| RNS deployments (contract addresses) | https://docs.skymavis.com/ronin/rns/reference/deployments |
| RNS frontend design guidelines | https://docs.skymavis.com/ronin/rns/reference/frontend-guidelines |
| RNS domain management | https://id.roninchain.com/ |
| RNS contracts source (Solidity) | https://github.com/axieinfinity/rns-contracts |
| ENSIP-12 (avatar text records spec) | https://docs.ens.domains/ensip/12/ |
| Wagmi useReadContracts | https://wagmi.sh/react/api/hooks/useReadContracts |
| Wagmi multicall bug #4856 | https://github.com/wevm/wagmi/issues/4856 |
| Wagmi v3 connector separation (#5214) | https://github.com/wevm/wagmi/pull/5214 |
| Wagmi latest releases | https://github.com/wevm/wagmi/releases |
| rnsjs npm (v0.2.3, stale) | https://www.npmjs.com/package/@roninnetwork/rnsjs |
| Ronin L2 hardfork blog | https://blog.roninchain.com/p/powering-ronins-homecoming-to-ethereum |
| Ronin Stash migration (extended to Sep 30) | https://x.com/TheRoninRadio/status/2091194686388232668 |
| Waypoint → Stash original announcement | https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash |
| Ronin Stash migration portal | https://wallet.roninchain.com/app/migrating |
| Ronin Account deprecation | https://docs.skymavis.com/mavis/ronin-account/overview |
| viem `createClient` blockTime/cacheTime default | https://github.com/wevm/viem/blob/main/src/clients/createClient.ts |
| viem `ronin` chain definition (no `blockTime`, multicall3) | https://github.com/wevm/viem/blob/main/src/chains/definitions/ronin.ts |
| Ronin network info (~2 s blocks, RPC) | https://docs.roninchain.com/developers/network/ |
| Ronin Flashblocks (~250 ms pre-confirmations) | https://docs.roninchain.com/developers/network/flashblocks |
| viem 2.56.0 release (tempo-scoped breaking) | https://github.com/wevm/viem/releases/tag/viem%402.56.0 |
| Multi-injected provider config | https://github.com/skymavis/tanto-kit |
| Related skill | `.pi/skills/frontend-web3/SKILL.md` |
| Related skill | `.pi/skills/ronin-waypoint-integration/SKILL.md` |
| Related skill | `.pi/skills/tanstack-query/SKILL.md` (cache coordination) |
| Related skill | `.pi/skills/deploy-ronin/SKILL.md` (L2 migration timeline) |
