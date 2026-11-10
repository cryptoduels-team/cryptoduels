---
name: ronin-waypoint-integration
description: >-
  Ronin Stash (Waypoint → Stash migration) integration via Privy.
  tanto-widget setup, Stash migration (deadline vencida 2026-09-30), JWT Validation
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
  - "Migrating from deprecated Waypoint to Ronin Stash (deadline vencida 2026-09-30)"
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
    verified: "2026-11-10"
    last_refresh: "2026-11-10"
---

> **Verificado 2026-10-13** (Privy Stash access-tokens ES256/issuer/audience + gas sponsorship token-gas + fiat on-ramp useDepositFunds).
> **CRITICAL: Ronin Waypoint → Ronin Stash (Privy) deprecation — MIGRACIÓN VENCIDA el 16 de octubre 2026.**
> Waypoint fue reemplazado por Ronin Stash, powered by Privy (anuncio 16 jun 2026). Deadline **final: 16 October 2026** (prórroga anunciada el 2026-10-02; antes 30-sep, extendido desde el 16-sep el 18-ago-2026) — después de esta fecha los NFTs, tokens y activos on-chain de Waypoint se pierden para siempre — los usuarios deberán migrar a Stash o seed phrase wallets. ([announcement](https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash), [deadline extension](https://x.com/TheRoninRadio/status/2091194686388232668), [prórroga a 16-oct](https://www.facebook.com/AxieInfinity/posts/1529829975833460/))
> **Corrección 2026-10-25:** esta skill decía «30 de septiembre». El plazo real se extendió al **16 de octubre de 2026**, ya vencido. Verificado en la [documentación oficial](https://docs.skymavis.com/mavis/ronin-waypoint/overview): *"Ronin Waypoint is now Ronin Stash, which utilizes Privy for wallet integration. To integrate Ronin Stash, refer to the Privy documentation."* — para Stash, Ronin ya **no** remite a `tanto-widget`.
> **Decisión del proyecto: [ADR-0027](../../docs/adr/0027-player-wallet-signing-only-mvp.md)** — el MVP usa solo wallets de firma propia (Ronin Wallet EIP-6963 + WalletConnect/Reown); keyless pospuesto a post-MVP con Privy directo; `tanto-widget` fuera del camino crítico.
> Referencia Privy: ([docs](https://docs.privy.io/wallets/global-wallets/overview)).
> tanto-widget **0.0.6** en GitHub (fix Saigon chainId 202601, 2026-02-06) — **no publicado en NPM** (latest NPM: 0.0.5, lockfile `0.0.5(bc5c407c)`). Proyecto tiene `^0.0.5`. ([release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6)), ([NPM latest](https://www.npmjs.com/package/@sky-mavis/tanto-widget)).
> tanto-wagmi **0.0.11** — **DEPRECATED on NPM** ("Package no longer supported by Sky Mavis"), ([NPM](https://www.npmjs.com/package/@sky-mavis/tanto-wagmi)). tanto-connect **0.0.22** — **deprecated**, ([release note](https://github.com/skymavis/tanto-kit/releases/tag/tanto-connect%2F0.0.22)). viem **project pin `^2.56.7`** (apps/web + packages/shared, lockfile resuelve `2.56.7`). 2.57.0 (2026-09-29) introduce BREAKING entrypoint rejections: `viem/abi`, `viem/contract`, `viem/public`, `viem/wallet` ya no se pueden importar directamente — usar desde `viem` root o `viem/actions` ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.0), [migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)). No afecta a CryptoDuels: **verificado 0 matches** en `apps/web/src/wallet` y `packages/shared/src` de `from 'viem/(abi|contract|public|wallet)'` — los imports usan `viem` root / `viem/chains` / `viem/actions`. Latest stable viem: **2.57.17** ([releases](https://github.com/wevm/viem/releases)). jose project pin **`^6.2.12`** (apps/worker — resuelve **6.2.17**) — 6.2.13 renombró `PEMImportOptions` → `KeyImportOptions` y ahora apunta a ES2022; 6.2.16-6.2.17 rechazan `maxTokenAge`/`cacheDuration`/`clockTolerance` negativos. Sin API break para configs positivas válidas. ([changelog](https://github.com/panva/jose/blob/main/CHANGELOG.md)). wagmi **2.x** (proyecto — v3 breaking: `useAccount`→`useConnection`, migración pendiente). Ronin Account — documentación será deprecada pronto, ([overview](https://docs.skymavis.com/mavis/ronin-account/overview)).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront.

# Ronin Stash (Waypoint) Integration

## 0. Migration Complete — Waypoint → Ronin Stash (VENCIDA 2026-09-30)

> **STATUS: La migración Waypoint → Ronin Stash VENCIÓ el 30 de septiembre 2026.**
> Ronin Waypoint fue oficialmente reemplazado por **Ronin Stash** (Powered by Privy).
> Después de esta fecha, los NFTs, tokens y activos on-chain de Waypoint se pierden
> para siempre — los usuarios debían migrar a Stash o seed phrase wallets.
>
> - **Announcement**: https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash
> - **Deadline extension**: https://x.com/TheRoninRadio/status/2091194686388232668
> - **Migration portal** (referencia): https://wallet.roninchain.com/app/migrating
> - **Privy docs**: https://docs.privy.io/wallets/global-wallets/overview
>
> **Estado actual de CryptoDuels:**
> - **Waypoint está retirado y su validador ya no existe en el árbol.** ADR-0027 pospone el acceso keyless y lo hará con Privy directo; el `WaypointValidator` que vivía en `apps/worker/src/auth/waypoint.ts` se borró el 2026-11-01 por ser código muerto (sin importadores). Lo que sigue en esta skill es **referencia de patrón**, no código implementado.
> - tanto-widget v0.0.5 (NPM) no integra Stash/Privy nativamente aún
> - JWKS endpoint/issuer NO cambiarán automáticamente — el provider Stash/Privy
>   **NO expone un endpoint OIDC/JWKS público** (actúa como auth provider OAuth-compliant
>   con access tokens ES256/SPKI). Ver §10 para el modelo nuevo. ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview))
> - El flow de auth OAuth/OIDC migrará vía Privy SDK — no cambiar para MVP, pero planificar
>
> **Plan de migración:**
> 1. Si el plan pasa por exponer wallets Stash como provider de Global Wallets, solicitar
>    acceso ya: es una **feature gated** en Privy (Dashboard → Global Wallet → My app →
>    **Request access**) y la aprobación añade lead-time. ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview))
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

`@sky-mavis/tanto-widget` maneja todo: wallet connection, keyless (Stash), fiat on-ramp, RNS.

```tsx
import { tantoConfig, TantoProvider, useTantoModal } from "@sky-mavis/tanto-widget";

function Providers({ children }) {
  return (
    <TantoProvider config={tantoConfig({ clientId: "yourClientId" })}>
      {children}
    </TantoProvider>
  );
}
```

- `clientId` desde Ronin Developer Console
- `keylessWalletConfig` habilita Stash social login
- `walletConnectConfig` habilita WalletConnect v2

**Deep dive:** [waypoint-examples.md](references/waypoint-examples.md)

---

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

## 8. Gas Sponsoring (Privy — Stash)

Privy gestiona gas sponsorship directamente en el dashboard, **no** via un flag `gas: { enabled: true }` en el provider (ese patrón no existe en Privy docs).

| Modo | Cómo se paga | Configuración |
|------|--------------|---------------|
| App covers (tu app paga) | Prepaid credits o postpaid billing | Privy Dashboard → `Billing > Fee sponsorship` |
| User pays (token gas) | Stablecoin del wallet del usuario (USDC, USDT, EURC, USDG, USDC.e) — no necesita ETH | Privy Dashboard → configurar `sponsor_options` |

Flujo de `transfer` API: `sponsor_options` → Privy verifica elegibilidad → ejecuta tx patrocinada.

> Gas Sponsoring de Privy solo cubre txs firmadas por el wallet Stash del usuario. `createDuel` lo envía el operador backend — no aplica.

> **Gotcha**: `sponsor_options` en modo "user pays" exige que el asset esté habilitado en el dashboard para el chain específico. Error `400 — asset not configured` si no.

**Referencia**: [Privy — Setting up gas sponsorship](https://docs.privy.io/wallets/gas-and-asset-management/gas/setup)

> **Legacy (era Waypoint)**: durante la transición existía el patrocinio de Ronin — Global (Ronin, 5 txs gratis por usuario nuevo) y Local Studio (Studio + Ronin 50/50). Verificar con Ronin si ese programa continúa bajo Stash.

## 9. Fiat On-Ramp (Privy)

Privy integra fiat on-ramp via el hook `useDepositFunds` de `@privy-io/react-auth` — abre un modal que integra múltiples proveedores.

> **⚠️ `@privy-io/react-auth` NO es una dependencia de este proyecto hoy.** Debe añadirse manualmente (`pnpm add @privy-io/react-auth`) antes de que cualquier código aquí compile. Esta es orientación forward-looking para la migración Stash/Privy.

Proveedores disponibles: **Stripe** (Embedded Components for Crypto Onramp), **MoonPay**, **Meld** (requiere KYB para 50+ monedas). Soporte USD, EUR, AUD, BRL out-of-the-box.

> **Legacy (era Waypoint)**: el deposit legacy `@sky-mavis/waypoint/deposit` (Transak/Ramp/Onmeta) es del modelo anterior a Stash/Privy. No usar en código nuevo.

Mostrar solo cuando `vaultBalance < selectedTierAmount` y hay wallet Stash conectada.

> **Testing**: Stripe onramp soporta `fiat.environment: 'sandbox'` para `depositFunds`. No requiere fondos reales.

**Referencia**: [Privy — Deposit modal](https://docs.privy.io/wallets/funding/use-deposit-funds)

## 10. JWT Validation (Backend)

> **CRITICAL**: Los JWKS de Waypoint se migran al keyset de Privy durante la transición Stash — el backend DEBE actualizarse programáticamente. En CryptoDuels la validación vive en `apps/worker/src/auth/waypoint.ts` (`WaypointValidator`) con **`jose`** (`createRemoteJWKSet` + `jwtVerify`) — NO `jwks-rsa`/`jsonwebtoken`.

| Propiedad | Valor (Waypoint — Viejo) | Valor (Stash/Privy — Nuevo) |
|-----------|--------------------------|-----------------------------|  
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` | No expone JWKS público (Privy Global Wallets **no** es OIDC/JWKS) |
| Issuer | `https://id.skymavis.com` | `privy.io` |
| Audience | Tu Client ID del Developer Console | Tu Privy App ID |
| Algorithm | **RSA** (`RS256`) — keys reales devueltos por el endpoint ([endpoint](https://waypoint.roninchain.com/.well-known/jwks.json)) | **ES256** (ECDSA P-256 + SHA-256) — `importSPKI("...", "ES256")` con jose |
| Key source | JWKS endpoint auto-refresh via `createRemoteJWKSet` | SPKI copy-paste del Privy Dashboard (`Configuration > App settings`) o `jwtVerificationKey` en `PrivyClient` |
| Key rotation | Cada 6 semanas (grace period 7 días) | No aplica — key estática desde dashboard |

```ts
import { createRemoteJWKSet, jwtVerify, importSPKI } from 'jose';

// ═══════════════════════════════════════════════════════════
// Viejo: Waypoint (RSA, JWKS remote) — apps/worker/src/auth/waypoint.ts
// ═══════════════════════════════════════════════════════════
const jwks = createRemoteJWKSet(
  new URL('https://waypoint.roninchain.com/.well-known/jwks.json'),
  { cooldownDuration: 30_000 }
);
const { payload: waypointPayload } = await jwtVerify(token, jwks, {
  issuer: 'https://id.skymavis.com',
  audience: clientId,       // Developer Console CLIENT ID
  clockTolerance: '60s',
  algorithms: ['RS256'],    // RSA keys only
});

// ═══════════════════════════════════════════════════════════
// Nuevo: Privy Stash (ES256, SPKI/jose) — cuando se migre
// ═══════════════════════════════════════════════════════════
// Opción A — jose manual (recommended para backend propio):
const verificationKey = await importSPKI(
  process.env.PRIVY_VERIFICATION_KEY!,  // SPKI copy del Privy Dashboard
  'ES256'
);
const { payload: privyPayload } = await jwtVerify(token, verificationKey, {
  issuer: 'privy.io',
  audience: process.env.PRIVY_APP_ID!,  // Privy App ID (no Client ID)
  clockTolerance: '60s',
  // ES256 es automático con importSPKI(..., 'ES256')
});

// Verificación: ver la doc oficial de Privy — https://docs.privy.io/authentication/user-authentication/access-tokens
```

Ver implementación completa en `references/waypoint-examples.md` (§waypoint-jwt-validator.ts).

> **Nota de migración**: Cuando se publique la integración server-side de Stash, revalidar el flow de `POST /auth/waypoint` contra la documentación de Privy — no asumir el swap del JWKS. El modelo de tokens Privy es un access token JWT ES256 firmado con SPKI desde el dashboard, no un JWKS remoto como Waypoint.

**jose 6.2.10 (2026-08-21):** endurece sin romper API — exige políticas de verificación explícitas, rechaza duraciones inválidas y metadata de clave ausente en JWKS, y rechaza protected header vacío y JWE AAD inválido ([release](https://github.com/panva/jose/releases/tag/v6.2.10)). El proyecto ya está en `^6.2.12` (`apps/worker`); regression-checkear `WaypointValidator` y `apps/worker/src/auth/waypoint.test.ts` tras cualquier bump.

**jose 6.2.12 (2026-09-05):** performance improvements — AES-GCM sin copy, JWKS dedup pending imports (beneficia `createRemoteJWKSet`/`jwtVerify` en `WaypointValidator` bajo carga concurrente de jugadores conectándose), single-signature JWS encode una vez, native encoding. Sin API breaks. ([release](https://github.com/panva/jose/releases/tag/v6.2.12)).

**jose 6.2.13 (2026-10-xx):** renombró `PEMImportOptions` → `KeyImportOptions`, targets ES2022. Sin break para callers que usan `importSPKI`/`importPKCS8`/`importJWK` con los nombres actuales (se renombran internamente). ([changelog](https://github.com/panva/jose/blob/main/CHANGELOG.md)).

**jose 6.2.16-6.2.17 (2026-11-xx):** rechazan valores negativos en `maxTokenAge`, `cacheDuration` y `clockTolerance`. Sin break para configs positivas (el proyecto usa `clockTolerance: '60s'` → PASS). ([changelog](https://github.com/panva/jose/blob/main/CHANGELOG.md)).

**Migración al modelo de tokens Privy:** Privy Global Wallets **no** es un endpoint OIDC público (issuer + JWKS) al que se pueda migrar cambiando la URL: el Privy app del provider, alojado en un subdomain aislado, actúa como **auth provider OAuth-compliant**; los usuarios reciben un **custom access token** y las direcciones wallet se adjuntan al requester app como **cross-app linked accounts**. Toda firma/transacción cross-app exige confirmación explícita del usuario en un popup sobre el subdomain del provider; existe modo provider **read-only** (solo exposición de address) ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview)). Cuando se publique la integración server-side de Stash, revalidar el flow de `POST /auth/waypoint` contra esa documentación — no asumir el swap del JWKS.

## 11. Authentication Flow

| Auth Type | Protocol | Token | Endpoint |
|-----------|----------|-------|----------|
| Stash (Privy) | OAuth/OIDC | JWT access token (ES256, issuer `privy.io`) | `POST /auth/waypoint` |
| Ronin Wallet | SIWE (EIP-4361) | Signed message (ECDSA secp256k1) | `POST /auth/siwe` |

Ambos resultan en sesión backend con dirección Ronin. Usar `sub` del JWT como address Stash.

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

1. **Stash migration:** vencida el 2026-09-30. Waypoint deprecado. [fuente](https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash)
2. **JWKS endpoint:** Privy Global Wallets gated — no JWKS publico disponible. [fuente](https://docs.privy.io)
3. **Headless Client API:** Requiere SDK delegation. No documentacion publica completa.
4. **Trial Mode:** Max 200 usuarios, 50 RON. Contactar Sky Mavis PoC para allowlist.
5. **Redirect URI:** Configurar en Developer Console ANTES de deploy. No hay wildcard.
6. **Gas Sponsoring:** Solo disponible en produccion, no testnet.
7. **Multi-injected provider:** tanto-widget maneja EIP-6963 automaticamente.
8. **tante-wagmi deprecado:** No usar. usar tanto-widget v0.0.5+.

---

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
| Ignorar migración Waypoint→Stash | Deadline vencida 30 Sep 2026 — usuarios pierden acceso | Planificar migración a Stash |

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