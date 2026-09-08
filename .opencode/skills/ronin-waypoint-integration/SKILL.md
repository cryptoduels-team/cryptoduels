---
name: ronin-waypoint-integration
description: >-
Ronin Stash (Waypoint → Stash migration) integration via Privy.
    tanto-widget setup, Stash migration deadline (Sep 30 2026), JWT Validation
   (JWKS 6-week rotation + Privy OAuth-provider token model), Gas Sponsoring,
   Fiat On-Ramp, Headless SDK delegation, multi-injected provider config.
   Legacy: Waypoint→Stash, tanto-wagmi/tanto-connect deprecations,
   Ronin Account deprecation.
   Triggers: Stash, Waypoint, keyless, social login, Gas Sponsoring, fiat on-ramp,
   trial mode, Developer Console, JWKS, keylessWalletConfig, HeadlessClient,
   tanto-wagmi, tanto-connect, tanto-widget, Privy, Ronin Stash, Stash migration.
trigger: "cuando se integra Ronin Waypoint/Stash o se configura Gas Sponsoring"
scope: web3
auto_invoke:
  - "Integrating Ronin Stash (Waypoint) keyless wallet"
  - "Configuring Gas Sponsoring for Stash/Waypoint users"
  - "Setting up fiat on-ramp deposit flow"
  - "Validating Waypoint/Stash JWT tokens on backend"
  - "Headless SDK delegation authorize"
  - "Migrating from deprecated Waypoint to Ronin Stash (deadline Sep 2026)"
  - "Post-Skynet RPC migration config"
  - "Migrating from deprecated tanto-wagmi/tanto-connect"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
    filePattern:
      - "**/wallet/**"
      - "**/auth/**"
      - "**/*waypoint*"
      - "**/*stash*"
      - "**/*privy*"
      - "**/*tanto*"
    priority: 75
    verified: "2026-09-08"
    last_refresh: "2026-09-08"
---

> **Verificado 2026-09-08** (refresh `web3` group — viem/jose bump).
> **CRITICAL: Ronin Waypoint → Ronin Stash (Privy) deprecation.**
> Waypoint fue reemplazado por Ronin Stash, powered by Privy (anuncio 16 jun 2026). Deadline: **30 September 2026** (extendido desde el 16-sep el 18-ago-2026) — después de esta fecha los NFTs, tokens y activos on-chain de Waypoint se pierden para siempre — los usuarios deberán migrar a Stash o seed phrase wallets. ([announcement](https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash), [deadline extension](https://x.com/TheRoninRadio/status/2091194686388232668))
> Referencia Privy: ([docs](https://docs.privy.io/wallets/global-wallets/overview)).
> tanto-widget **0.0.6** published on GitHub (fix Saigon chainId) — **still not on NPM** as of 2026-09-08 (latest NPM: 0.0.5). Proyecto tiene `^0.0.5`. ([release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6)), ([NPM latest](https://www.npmjs.com/package/@sky-mavis/tanto-widget)).
> tanto-wagmi **0.0.11** — **DEPRECATED on NPM** ("Package no longer supported by Sky Mavis"), ([NPM](https://www.npmjs.com/package/@sky-mavis/tanto-wagmi)). tanto-connect **0.0.22** — **deprecated**, ([release note](https://github.com/skymavis/tanto-kit/releases/tag/tanto-connect%2F0.0.22)). viem latest **2.56.3** (2026-09-02) — 2.56.2: isHash odd-length hex fix + hexToBigInt/hexToNumber fix ([release](https://github.com/wevm/viem/releases/tag/viem%402.56.2)); 2.56.3: Tempo Zone portable declaration emit + Multisig chain inference ([release](https://github.com/wevm/viem/releases/tag/viem%402.56.3)). Los breaking changes de 2.56.0 afectan solo a `viem/tempo` (CryptoDuels no usa Tempo); el pin `^2.55.19` del proyecto ya resuelve a 2.56.x. ([2.56.0 changelog](https://github.com/wevm/viem/releases/tag/viem%402.56.0)). jose latest **6.2.12** (2026-09-05) — 6.2.11: JWE key management refactoring sin API breaks ([release](https://github.com/panva/jose/releases/tag/v6.2.11)); 6.2.12: performance (AES-GCM sin copy, JWKS dedup pending imports, single-signature JWS encode una vez, native encoding) sin API breaks ([release](https://github.com/panva/jose/releases/tag/v6.2.12)). Beneficia `createRemoteJWKSet`/`jwtVerify` en `WaypointValidator` bajo carga. El proyecto ya está en `^6.2.10` (`apps/worker`); regression-checkear `WaypointValidator` y `apps/worker/src/auth/waypoint.test.ts` tras cualquier bump. ([npm](https://registry.npmjs.org/jose/latest)). wagmi **2.x** (proyecto — v3 breaking: `useAccount`→`useConnection`, migración pendiente). Ronin Account — documentación será deprecada pronto, ([overview](https://docs.skymavis.com/mavis/ronin-account/overview)).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront.

# Ronin Stash (Waypoint) Integration

## 0. ⚠️ Migration Alert — Waypoint → Ronin Stash

> **CRITICAL**: Ronin Waypoint fue oficialmente reemplazado por **Ronin Stash** (Powered by Privy). Debe planificar la migración antes del **30 de septiembre 2026**.
>
> - **Migration portal**: https://wallet.roninchain.com/app/migrating
> - **Privy docs**: https://docs.privy.io/wallets/global-wallets/overview
> - **Announcement**: https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash ([deadline extension](https://x.com/TheRoninRadio/status/2091194686388232668))
>
> **Impacto en CryptoDuels:**
> - `@sky-mavis/tanto-widget` puede necesitar actualizar su provider interno (Privy)
> - JWKS endpoint/issuer cambiarán con la migración a Privy — ojo: Privy Global Wallets **NO** expone un endpoint OIDC/JWKS público (el provider actúa como auth provider OAuth-compliant con access tokens propios) → no es un simple swap de URL. Ver §10. ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview))
> - El flow de auth OAuth/OIDC puede migrar vía Privy SDK — no cambiar para MVP, pero planificar
> - Users existentes con Waypoint wallets necesitarán migrar sus activos o perderán acceso
>
> **Plan de migración:**
> 1. Si el plan pasa por exponer wallets Stash como provider de Global Wallets, solicitar acceso ya: es una **feature gated** en Privy (Dashboard → Global Wallet → My app → **Request access**) y la aprobación añade lead-time. ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview))
> 2. Monitorizar blog.roninchain.com y docs.skymavis.com para cambios en tanto-widget
> 3. Cuando tanto-widget actualice su provider a Stash/Privy, actualizar dependency
> 4. Considerar migrar usuarios existentes a Stash via migration portal
> 5. En UI, preparar fallback para usuarios que no migren a Stash

## 1. What is Stash (Waypoint)

Ronin Stash (formerly Waypoint, formerly Mavis ID, rebranded agosto 2024) es un wallet keyless (MPC) + sistema de cuentas Sky Mavis. Usuarios se autentican via email, Google, Apple o Facebook — sin seed phrase ni extensión de navegador. Dos shards: uno en dispositivo del usuario, otro en servidores Sky Mavis. La clave privada nunca se ensambla completa.

Para CryptoDuels: reduce la fricción de onboarding para usuarios sin crypto previo.

**Nota importante**: Waypoint fue deprecado (16 jun 2026) y reemplazado por Stash (Privy). La documentación Skymavis aún referencia "Waypoint". El nombre técnico en la API cambia a "Stash" gradualmente.

## 2. Stash (Waypoint) vs Ronin Wallet

| Feature | Ronin Stash/Waypoint (Keyless) | Ronin Wallet (Seed Phrase) |
|---------|-------------------------------|----------------------------|
| Login method | Email / Google / Apple / Facebook | Secret recovery phrase |
| Private key accessible | No | Yes |
| Browser extension required | No | Yes (or mobile app) |
| Gas Sponsoring eligible | Yes | No |
| In-app transaction UX | Popup (no redirect) | Extension popup or WalletConnect |
| Custodial model | Semi-custodial (MPC shards) | Self-custodial |
| Same address as extension wallet | No — distinct address | Yes |

> **Critical gotcha:** La dirección Stash/Waypoint y la de Ronin Wallet son DISTINTAS aunque pertenezcan a la misma cuenta Sky Mavis. Los balances son separados.

## 3. CryptoDuels Use Case

- Stash/Waypoint = onboarding para usuarios nuevos (social login → address → depositar USDC → duelo)
- Ronin Wallet = power users con presencia Ronin previa
- Ambos conectan via `@sky-mavis/tanto-widget` — superficie de integración única
- Gas Sponsoring: el operador CryptoDuels patrocina gas para que jugadores no necesiten RON

## 4. Setup con tanto-widget (ruta primaria)

Install:

```bash
pnpm add wagmi viem@2.x @tanstack/react-query @sky-mavis/tanto-widget
```

> tanto-widget **0.0.5** es NPM latest. **0.0.6** fix Saigon chainId ([PR #72](https://github.com/skymavis/tanto-kit/pull/72)) disponible en GitHub pero **no publicado en NPM** aún [verificado 2026-09-01, sin releases nuevas]. Si se necesita testnet signing correcto, esperar publicación NPM o usar build desde GitHub tag.

Configuración con RPC de terceros (obligatorio post-Skynet sunset):

```ts
import { getDefaultConfig } from '@sky-mavis/tanto-widget';
import { ronin, saigon } from 'viem/chains';
import { http } from 'wagmi';

const IS_TESTNET = process.env.NEXT_PUBLIC_CHAIN_ID === '202601';

export const wagmiConfig = getDefaultConfig({
  appMetadata: {
    appName: 'CryptoDuels',
    appIcon: 'https://cryptoduels.gg/icon.png',
    appDescription: 'P2P 1v1 duels on Ronin',
    appUrl: 'https://cryptoduels.gg',
  },
  keylessWalletConfig: {
    clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
    chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 2020),
    waypointOrigin: 'https://waypoint.roninchain.com',
    popupCloseDelay: 1200,
  },
  // Post-Skynet sunset: transports con RPC de terceros OBLIGATORIO
  transports: {
    [ronin.id]: http(process.env.NEXT_PUBLIC_RONIN_RPC_URL!),
    [saigon.id]: http(process.env.NEXT_PUBLIC_SAIGON_RPC_URL!),
  },
  chains: IS_TESTNET ? [saigon, ronin] : [ronin, saigon],
  initialChainId: IS_TESTNET ? 202601 : 2020,
  // multiInjectedProviderDiscovery deshabilitado cuando tanto-widget está presente
  multiInjectedProviderDiscovery: false,
});
```

> `transports` es una opción Wagmi estándar que `getDefaultConfig` pasa directamente a `createConfig`. Si se omite, usa `chain.rpcUrls.default` — que puede apuntar a Skynet (sunset) → **siempre especificar**.
>
> `multiInjectedProviderDiscovery: false` es **recomendado** cuando tanto-widget está presente. tanto-widget introduce su propio provider inyectado y la detección multi-provider de Wagmi puede generar conflictos. ([tanto-wagmi README](https://github.com/skymavis/tanto-kit)).

### keylessWalletConfig Parameters

| Param | Required | Notes |
|-------|----------|-------|
| `clientId` | Yes | Developer Console → Wallet & Authentication → CLIENT ID |
| `chainId` | Yes | `2020` mainnet, `202601` Saigon testnet |
| `waypointOrigin` | No | Default `https://waypoint.roninchain.com` |
| `popupCloseDelay` | No | ms antes de cerrar popup post-tx |
| `enable` | No | Default `true`; `false` para deshabilitar Waypoint connector |

### tanto-widget 0.0.3+ Features

| Feature | Descripción | Uso CryptoDuels |
|---------|-------------|-----------------|
| `createAccountOnConnect` | Crea cuenta keyless automáticamente al conectar (Referral Program) | Activar si se necesita referral tracking |
| `TantoEmbeddedWidget` | Embed del widget en línea (no popup) | Para game UI in-game embed |

Referencia: [tanto-widget 0.0.3 release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget%2F0.0.3)

### Provider Wrap

```tsx
<WagmiProvider config={wagmiConfig}>
  <QueryClientProvider client={queryClient}>
    <TantoProvider config={{ hideConnectSuccessPrompt: true }}>
      {children}
    </TantoProvider>
  </QueryClientProvider>
</WagmiProvider>
```

### Environment Variables

```
NEXT_PUBLIC_WAYPOINT_CLIENT_ID=<from-developer-console>
NEXT_PUBLIC_RONIN_RPC_URL=https://ronin-mainnet.g.alchemy.com/v2/<KEY>
NEXT_PUBLIC_SAIGON_RPC_URL=https://saigon-testnet.roninchain.com/rpc
```

Proveedores RPC recomendados (post-Skynet): **Alchemy**, **Chainstack**, **dRPC**, **Moralis**. Todos soportan Ronin L2 desde el día 1 del hardfork.

### Next.js + pnpm Build Fix

```ts
const nextConfig = {
  webpack: (config) => {
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    return config;
  },
};
```

## 5. Web SDK Variants

### Standard SDK (via tanto-widget) — Ruta CryptoDuels

`@sky-mavis/tanto-widget` wraps `@sky-mavis/waypoint` internamente. Hooks Wagmi funcionan normalmente tras la conexión.

### Headless SDK (`@sky-mavis/waypoint`) — Delegate Permissions

Para flows de auth custom. Usa `delegationAuthorize`:

```ts
import { delegationAuthorize } from '@sky-mavis/waypoint';

const result = await delegationAuthorize({
  mode: 'popup',
  clientId: '<CLIENT_ID>',
  scopes: ['openid', 'email', 'profile', 'wallet'],
});
// Persistir shard para reconexión sin re-auth:
sessionStorage.setItem('waypoint-token', result.token);
localStorage.setItem('waypoint-shard', result.clientShard);
```

### Authorization Scopes

| Scope | Effect |
|-------|--------|
| `openid` | Required — returns ID token |
| `wallet` | **Usuario debe crear/conectar wallet keyless.** Omitir = auth sin wallet |
| `email`, `profile` | Incluir claims en token |

> **CryptoDuels decision:** tanto-widget (Standard) para MVP. Headless SDK reservado para flows custom futuros (re-auth in-game sin popup completo).
>
> **Referencia Privy:** Stash utiliza el modelo de **Privy Global Wallets** para interoperabilidad cross-app. ([overview](https://docs.privy.io/wallets/global-wallets/overview)).

## 6. Trial Mode

| Límite | Valor |
|--------|-------|
| Max usuarios (keyless connections) | 200 |
| Max volumen gas total | 50 RON |
| Aprobación requerida | No |

Trial Mode limits son **silenciosos** — el usuario 201 receive error genérico. Monitorear en Developer Console.

## 7. Production Upgrade + Redirect URI Allow-List

1. Developer Console → tu proyecto → **Request Upgrade** → rellenar Reason
2. Sky Mavis revisa en **1 working day** → aprobado: usuarios + gas ilimitados

**Configuración OBLIGATORIA en Console (AGENTS.md: "Redirect URLs validadas contra allow-list"):**
- Wallet & Authentication → Initialize
- **Redirect URI**: `https://cryptoduels.gg/auth/callback` + `http://localhost:3000/auth/callback`
- **Origin URI**: `https://cryptoduels.gg`
- Token Expire Duration: `3600s`

> La Redirect URI debe coincidir EXACTAMENTE con la que se pasa en `redirectUrl` del SDK. Un mismatch falla silenciosamente con error CORS-like.

## 8. Gas Sponsoring

Operador CryptoDuels patrocina gas para que usuarios Stash/Waypoint nunca necesiten RON.

| Tipo | Financiado por | Quién configura |
|------|----------------|----------------|
| Global | Ronin | Ronin (5 txs gratis por nuevo usuario) |
| Local Studio | Studio + Ronin (50/50 o studio 100%) | Studio via Ronin template |

Flujo: Stash/Waypoint verifica elegibilidad → Local Studio → Global → usuario paga.

**Scope para CryptoDuels:** cubrir `depositUSDC()` y `withdraw()` en Vault contract.

> Gas Sponsoring solo cubre txs firmadas por el usuario Stash/Waypoint. `createDuel` lo envía el operador backend — no aplica.

## 9. Fiat On-Ramp

```bash
pnpm add @sky-mavis/waypoint
```

```ts
import { Deposit } from '@sky-mavis/waypoint/deposit';

const deposit = new Deposit({ clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID! });
deposit.start({
  walletAddress: `ronin:${address.replace(/^0x/, '')}`, // 'ronin:' prefix obligatorio
  fiatAmount: minimumUsdc,
  fiatCurrency: 'USD',
  cryptoCurrencyCode: 'USDC',
});
```

Proveedores: Transak, Ramp Network, MoonPay, Onmeta.

Mostrar solo cuando `vaultBalance < selectedTierAmount` y hay dirección Stash/Waypoint conectada.

## 10. JWT Validation (Backend)

> **CRITICAL**: Los JWKS de Waypoint se migran al keyset de Privy durante la transición Stash — el backend DEBE actualizarse programáticamente. En CryptoDuels la validación vive en `apps/worker/src/auth/waypoint.ts` (`WaypointValidator`) con **`jose`** (`createRemoteJWKSet` + `jwtVerify`) — NO `jwks-rsa`/`jsonwebtoken`.

| Propiedad | Valor |
|-----------|-------|
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` (Viejo) → keyset Privy (Nuevo, URL sin publicar) |
| Issuer | `https://id.skymavis.com` (Viejo) → modelo Privy (Nuevo, ver abajo) |
| Audience | Tu Client ID del Developer Console |
| Algorithm | EC P-256 (`"kty":"EC"`, `"crv":"P-256"`) |
| Key rotation | Cada 6 semanas (grace period 7 días) |

```ts
import { createRemoteJWKSet, jwtVerify } from 'jose';

// jose auto-caches keys; cooldownDuration = min interval between refreshes
const jwks = createRemoteJWKSet(new URL('https://waypoint.roninchain.com/.well-known/jwks.json'), {
  cooldownDuration: 30_000,
});

const { payload } = await jwtVerify(token, jwks, {
  issuer: 'https://id.skymavis.com',
  audience: clientId, // Developer Console CLIENT ID — never omit
  clockTolerance: '60s',
});
```

Ver implementación completa en `references/waypoint-examples.md` (§waypoint-jwt-validator.ts).

**jose 6.2.10 (2026-08-21):** endurece sin romper API — exige políticas de verificación explícitas, rechaza duraciones inválidas y metadata de clave ausente en JWKS, y rechaza protected header vacío y JWE AAD inválido ([release](https://github.com/panva/jose/releases/tag/v6.2.10)). El proyecto ya está en `^6.2.10` (`apps/worker`); regression-checkear `WaypointValidator` y `apps/worker/src/auth/waypoint.test.ts` tras cualquier bump.

**jose 6.2.12 (2026-09-05):** performance improvements — AES-GCM sin copy, JWKS dedup pending imports (beneficia `createRemoteJWKSet`/`jwtVerify` en `WaypointValidator` bajo carga concurrente de jugadores conectándose), single-signature JWS encode una vez, native encoding. Sin API breaks. ([release](https://github.com/panva/jose/releases/tag/v6.2.12)). Si el worker experimenta latencia alta en validación JWT durante picos de conexión, considerar bump explícito a `^6.2.12`.

**Migración al modelo de tokens Privy:** Privy Global Wallets **no** es un endpoint OIDC público (issuer + JWKS) al que se pueda migrar cambiando la URL: el Privy app del provider, alojado en un subdomain aislado, actúa como **auth provider OAuth-compliant**; los usuarios reciben un **custom access token** y las direcciones wallet se adjuntan al requester app como **cross-app linked accounts**. Toda firma/transacción cross-app exige confirmación explícita del usuario en un popup sobre el subdomain del provider; existe modo provider **read-only** (solo exposición de address) ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview)). Cuando se publique la integración server-side de Stash, revalidar el flow de `POST /auth/waypoint` contra esa documentación — no asumir el swap del JWKS.

## 11. Authentication Flow

| Auth Type | Protocol | Token | Endpoint |
|-----------|----------|-------|----------|
| Stash/Waypoint | OAuth/OIDC (Privy → Skymavis) | JWT ID token | `POST /auth/waypoint` |
| Ronin Wallet | SIWE (EIP-4361) | Signed message | `POST /auth/siwe` |

Ambos resultan en sesión backend con dirección Ronin. Usar `sub` del JWT como address Stash/Waypoint.

**Flujo completo (dual auth Waypoint + SIWE, hook `useAuthMethod`) en `references/waypoint-examples.md`.**

> **Deperaciòn CRITICAL**: `@safe-global/siwe` fue **eliminada** del registry npm (404). La verificación SIWE para dApps ya no está mantenida como paquete independiente. Si se usa `@safe-global/siwe` en el proyecto, reemplazar con `viem/siwe` o `@spruceid/siwe-parser`.
>
> `siwe` v3.0.0 en npm depende de `@spruceid/siwe-parser` v3.0.0 y tiene `ethers` como peer dependency — **NO** soporta viem directamente. ([npm](https://registry.npmjs.org/siwe)).

## 12. Ronin L2 Migration — COMPLETADA (12 mayo 2026)

| Evento | Fecha | Chain ID |
|--------|-------|----------|
| Saigon Testnet L2 | 5 febrero 2026 (bloque 45,528,550) | 2021 → **202601** |
| Ronin Mainnet L2 | **12 mayo 2026 (bloque #55577490)** | Permanece **2020** |

Stack: OP Stack (Optimism + Conduit + EigenDA). ~10h de downtime durante la migración.

**Impacto en CryptoDuels:**
- `chainId` en `keylessWalletConfig`: sin cambio (mainnet sigue en 2020)
- `eth_getLogs`: no puede abarcar rango L1+L2 en una sola call → separar por rango de bloques
- Block times: 100-200ms (15× más rápido que antes)
- **Skynet RPC: SUNSET** → configurar `transports` con terceros (ver §4)
- RON sigue siendo gas token. Gas Sponsoring sin cambios mecánicos.

## 13. Gotchas

| Gotcha | Impacto | Mitigación |
|--------|---------|-----------|
| Waypoint → Stash/Privy deprecation | 30 Sep 2026 deadline — cambios en JWKS, auth flow, tanto-widget provider | Monitorizar docs.skymavis.com y blog.roninchain.com. Planificar migración. |
| Privy Global Wallets provider access es gated | Sin aprobación previa no se pueden exponer wallets como provider — lead-time en el plan de migración | Click **Request access** en Privy Dashboard (Global Wallet → My app) cuanto antes ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview)) |
| jose 6.2.10+ más estricto + 6.2.12 JWKS dedup | 6.2.10 exige políticas de verificación explícitas — puede tumbar validación runtime si el código es laxo; 6.2.12 optimiza JWKS dedup bajo carga | `apps/worker` ya en `^6.2.10`; regression-check de `WaypointValidator` (`apps/worker/src/auth/waypoint.ts`) tras bumps. Beneficio 6.2.12: reducción de latencia en `createRemoteJWKSet` cuando múltiples jugadores autentican simultáneamente ([6.2.10 release](https://github.com/panva/jose/releases/tag/v6.2.10), [6.2.12 release](https://github.com/panva/jose/releases/tag/v6.2.12)) |
| Migration portal deadline | 30 Sep 2026 — sin migración, usuarios pierden acceso a activos | Notificar usuarios. Mostrar enlace a [wallet.roninchain.com/app/migrating](https://wallet.roninchain.com/app/migrating) |
| Skynet RPC en sunset | `http()` sin URL usa Skynet → puede fallar | Siempre pasar `transports` con URL tercero |
| Trial Mode limit silencioso | Usuario 201 → error genérico | Monitorear Console; mostrar mensaje "beta capacity" |
| Stash address ≠ Ronin Wallet address | Misma cuenta, 2 addresses diferentes | Usar address del connector activo |
| Redirect URI mismatch | Auth falla silenciosamente | Registrar prod + localhost en Console |
| JWKS cache invalidation | Key expira 7 días post-rotación | Cache TTL ≤ 3 días; loggear `kid` mismatches |
| Gas Sponsoring solo cubre txs usuario | `createDuel` (operador) no cubierto | Operador paga su propio gas |
| `ronin:` prefix en deposit address | Ramp falla sin él | `ronin:${address.replace(/^0x/, '')}` |
| Token expiry 1h por default | Sesión larga expira mid-game | Silent re-auth antes de expirar |
| `wallet` scope omitido | Auth sin wallet keyless | Siempre incluir `wallet` scope |
| Client shard loss (Headless) | Re-auth desde cero | Persistir `clientShard` en localStorage |
| Next.js + pnpm `pino-pretty` error | Build falla en WalletConnect deps | Añadir webpack externals |
| `eth_getLogs` cross L1/L2 | Datos incompletos | Separar queries por rango de bloques |
| tanto-widget < 0.0.6 Saigon chainId | Firmas fallan en testnet (chainId incorrecto) | `0.0.6` tiene el fix ([PR #72](https://github.com/skymavis/tanto-kit/pull/72)) pero **no publicado en NPM**; `0.0.5` es latest — monitorizar se publica. [GitHub release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget%2F0.0.6) — [NPM latest](https://www.npmjs.com/package/@sky-mavis/tanto-widget) |
| wagmi v3 breaking hooks | `useAccount`→`useConnection`, `useAccountEffect` ya no existe como callback, `useSwitchAccount`→`useSwitchConnection` | **No aplicar aún** — proyecto en `wagmi@^2`. Investigado (2026-08-04). Planificar cuando se actualice a v3 ([migrate-from-v2-to-v3](https://github.com/wevm/wagmi/blob/main/site/react/guides/migrate-from-v2-to-v3.md)) |
| viem 2.55.11 EIP-712 strict | Rejects nonstandard `uint`/`int` aliases — usar `uint256`/`int256` | Ver [viem v2.55.11 release](https://github.com/wevm/viem/releases/tag/viem%402.55.11) |
| Ronin Account documentation deprecated | Documentation será deprecada pronto | No usar Ronin Account; usar Stash/Waypoint para keyless auth. ([overview](https://docs.skymavis.com/mavis/ronin-account/overview)) |
| `@safe-global/siwe` package removed | npm 404 — package ya no existe | Usar `viem/siwe` para verificación SIWE (EIP-4361) o `@spruceid/siwe-parser` sin ethers peer dep |
| `siwe` v3.0.0 requires ethers peer dep | NO soporta viem directamente — incompatible con proyecto | Usar `viem/siwe` (ya incluido en proyecto) para generate + verify SIWE messages |
| multiInjectedProviderDiscovery con tanto-widget | Provider injection conflicts | `multiInjectedProviderDiscovery: false` en wagmi config ([tanto-wagmi README](https://github.com/skymavis/tanto-kit)) |

## 14. Anti-Patterns

| Anti-Pattern | Por qué está mal | Correcto |
|-------------|-----------------|---------|
| Omitir `transports` en `getDefaultConfig` | Default Skynet (sunset) → fallo silencioso | Siempre pasar `transports` con RPC tercero |
| Stash/Waypoint address = Ronin Wallet address | Addresses distintas, balances separados | Address del connector activo |
| JWKS fetch por request | Rate limits + latencia | `jwks-rsa` con `cache: true` |
| Omitir `audience` en JWT verify | Cualquier JWT Stash/Waypoint aceptado | Validar `audience === clientId` |
| Gas Sponsoring sin allowlisting | Sponsorship no se aplica | Enviar contract + function names a Ronin |
| `createDuel` via Stash/Waypoint user | Arquitectura incorrecta | Operador backend envía; usuario solo deposita/retira |
| `@sky-mavis/tanto-connect` para proyectos nuevos | **DEPRECATED** (0.0.22) + `@sky-mavis/tanto-wagmi` **DEPRECATED** (NPM) | `@sky-mavis/tanto-widget` |
| Fiat on-ramp sin wallet conectada | Sin address destino | Gate tras dirección conectada |
| Ignorar migración Waypoint→Stash | Deadline 30 Sep 2026 — usuarios pierden acceso | Monitorizar y migrar antes del deadline |

## 15. tanto-wagmi: DEPRECATED — Legacy Only ⚠️

> **CRITICAL: `@sky-mavis/tanto-wagmi` está DEPRECATED on NPM.**
> "Package no longer supported by Sky Mavis" — ver [NPM](https://www.npmjs.com/package/@sky-mavis/tanto-wagmi).

**No usar en proyectos nuevos.** Referencia legacy: configuración de connectors (roninWallet, waypoint) en wagmi `createConfig`. Migrar a `@sky-mavis/tanto-widget` (§4).

## 16. Waypoint vs Account Abstraction (ERC-4337)

Waypoint **NO es ERC-4337**. Es EOA estándar via MPC.

| Característica | Waypoint/Stash (MPC) | ERC-4337 (AA) |
|----------------|---------------------|----------------|
| Tipo de cuenta | EOA estándar | Smart contract account |
| Gas sponsoring | Ronin Gas Sponsoring (custom) | Paymaster contract |
| Session keys | No nativo | Sí — feature core |
| Atomic batching | No | Sí |
| Bundler/EntryPoint | No aplica | Requiere infra ERC-4337 |

Ronin no tiene EntryPoint oficial en mainnet (2026). Para CryptoDuels MVP, Waypoint/Stash cubre el 95% del problema de UX sin complejidad AA.

## 17. ERC-1271 y SIWE

Waypoint/Stash es **EOA** → firmas ECDSA secp256k1 normales. El backend SIWE verifica con `ecrecover` sin código especial:

```ts
import { verifyMessage } from 'viem';
const valid = await verifyMessage({
  address: waypointAddress, // EOA del JWT sub
  message: siweMessage,
  signature: signatureFromWaypointPopup,
});
// No rama smart-contract: ecrecover suficiente
```

Usar `viem.verifyMessage` en backend — funciona para Waypoint, Ronin Wallet, y futuro Safe sin cambios.

## 18. Referencias Cruzadas

| Source | Contenido |
|--------|-----------|
| `../frontend-web3/SKILL.md` | Wagmi v2 hooks, USDC approval, wallet connection |
| `../siwe-authentication/SKILL.md` | SIWE flow para Ronin Wallet |
| `../deploy-ronin/SKILL.md` | Contract addresses, Saigon testnet |
| `../saga-orchestration/SKILL.md` | Deposit/Withdraw saga flows |

**Official docs:**
- Setup: https://docs.skymavis.com/mavis/ronin-waypoint/guides/get-started
- JWT validation: https://docs.skymavis.com/mavis/ronin-waypoint/guides/validate-token
- Gas sponsoring: https://docs.skymavis.com/mavis/ronin-waypoint/guides/sponsor-gas
- Deposit SDK: https://docs.skymavis.com/mavis/ronin-waypoint/reference/web-utilities-sdk
- tanto-widget: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget
- tanto-wagmi (deprecated): https://www.npmjs.com/package/@sky-mavis/tanto-wagmi
- RPC providers: https://docs.roninchain.com/developers/tools/node-providers
- L2 migration: https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum
- **Waypoint→Stash migration**: https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash
- **Privy Global Wallets**: https://docs.privy.io/wallets/global-wallets/overview
- **Migration portal**: https://wallet.roninchain.com/app/migrating

(End of file - total 398 lines)