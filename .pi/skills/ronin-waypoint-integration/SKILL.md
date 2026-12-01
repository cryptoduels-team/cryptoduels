---
name: ronin-waypoint-integration
description: >-
  Ronin Stash (Waypoint → Stash migration) integration via Privy.
  tanto-widget setup, Stash (Waypoint retirado; plazo vencido 2026-10-16), verificación de tokens
  (JWKS 6-week rotation + Privy OAuth-provider token model), Gas Sponsoring,
  Fiat On-Ramp, Headless SDK delegation, multi-injected provider config.
  Legacy: Waypoint→Stash, tanto-wagmi deprecation (NPM), tanto-connect
  transitive, Ronin Account deprecation.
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
  - "Migrating from deprecated Waypoint to Ronin Stash (plazo vencido 2026-10-16)"
  - "Privy SDK 3.0 breaking changes / keyless post-MVP con Privy directo"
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
    verified: "2026-11-24"
    last_refresh: "2026-12-01"
---

> **Verificado 2026-11-24** (Waypoint retirado y plazo consumado, ERC-1271 en wallets patrocinadas, pins reales del monorepo; docs.roninchain.com reorganizado bajo `/developers/`). **Refresh parcial 2026-12-01**: estado registry de tanto-connect, latest `@privy-io/react-auth` 3.52.1, interop webpack Next.js, atribución de la fecha canonical.
> **CRITICAL: Ronin Waypoint → Ronin Stash (Privy). Plazo vencido el 2026-10-16; Waypoint está retirado.**
> Ronin Stash sustituye a Waypoint (anuncio 16 jun 2026). Una cuenta Waypoint que no migró no pierde sus USDC on-chain —el vault no pierde nada— pero **pierde la capacidad de firmar** el `withdraw`: queda un saldo que su dueño no puede retirar. La retirada la confirma la redirección oficial (enlace abajo); la fecha **2026-10-16** es canonical del repo ([ADR-0027](../../docs/adr/0027-player-wallet-signing-only-mvp.md)), no una fecha oficial de Sky Mavis con URL primaria.
> La [documentación oficial](https://docs.skymavis.com/mavis/ronin-waypoint/overview) dice literalmente: *"Ronin Waypoint is now Ronin Stash, which utilizes Privy for wallet integration. To integrate Ronin Stash, refer to the Privy documentation."* — para Stash, Ronin ya **no** remite a `tanto-widget`.
> **Decisión del proyecto: [ADR-0027](../../docs/adr/0027-player-wallet-signing-only-mvp.md)** — el MVP usa solo wallets de firma propia (Ronin Wallet EIP-6963 + WalletConnect/Reown); keyless pospuesto a post-MVP con Privy directo; `tanto-widget` fuera del camino crítico.
> Referencia Privy: ([docs](https://docs.privy.io/wallets/global-wallets/overview)).
> tanto-widget **0.0.5** es el `latest` del registro y su packument declara `"viem": "2.x"` y `"wagmi": "2.x"` como peer deps — ese peer, no un aviso, es lo que bloquea wagmi v3 en el monorepo ([registry](https://registry.npmjs.org/@sky-mavis/tanto-widget), [ADR-0032](../../docs/adr/0032-wagmi-v3-migration-plan.md)). **0.0.6** (fix Saigon chainId 202601, 2026-02-06) sigue **sin publicar** a NPM ([release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6)). Proyecto: `^0.0.5`.
> tanto-wagmi **0.0.11** — **DEPRECATED on NPM**: todas las versiones (0.0.1–0.0.11) llevan el flag "Package no longer supported" ([NPM](https://www.npmjs.com/package/@sky-mavis/tanto-wagmi), verificado 2026-12-01 contra [registry](https://registry.npmjs.org/@sky-mavis%2Ftanto-wagmi)). tanto-connect **0.0.22** es el `latest` del registry **sin flag de deprecated** (verificado 2026-12-01) y es dep fija interna de tanto-widget 0.0.5 — no se añade como dependencia directa ([registry](https://registry.npmjs.org/@sky-mavis%2Ftanto-widget)).
> viem **`2.57.16` exacto** (sin caret) en los cinco `package.json` del monorepo. Las entrypoint rejections de 2.57.0 (`viem/abi`, `viem/contract`, `viem/public`, `viem/wallet`) siguen vigentes — **verificado 0 matches** en `apps/**` y `packages/**`, los imports usan `viem` root / `viem/chains` / `viem/actions` ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.0)). jose **`6.2.15` exacto** (`apps/worker`): 6.2.13 renombró `PEMImportOptions` → `KeyImportOptions` (ES2022); 6.2.16-6.2.17 rechazan `maxTokenAge`/`cacheDuration`/`clockTolerance` negativos — sin break para configs positivas válidas ([changelog](https://github.com/panva/jose/blob/main/CHANGELOG.md)).
> wagmi **`^2`** bloqueado por peer (v3 breaking: `useAccount`→`useConnection`, `useWriteContract` deja de devolver `mutateFn` — plan completo en [ADR-0032](../../docs/adr/0032-wagmi-v3-migration-plan.md)). la línea `@privy-io/react-auth` 3.x va por **3.52.1** (latest del registry, snapshot 2026-11-25 — [registry](https://registry.npmjs.org/@privy-io%2Freact-auth)); el salto a 3.0 trajo breaking changes con guía oficial de migración ([migration guide](https://docs.privy.io/basics/react/advanced/migrating-to-3.0)). Ronin Account — documentación deprecada ([overview](https://docs.skymavis.com/mavis/ronin-account/overview)).

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront.

# Ronin Stash (Waypoint) Integration

## 0. Waypoint retirado — Stash (Privy) es el reemplazo obligatorio

> **STATUS: plazo vencido el 2026-10-16. Waypoint ya no existe como backend de firma.**
> Ronin Stash (Powered by Privy) sustituyó a Waypoint. Una cuenta Waypoint sin migrar
> conserva sus activos on-chain pero no puede firmar; en CryptoDuels eso significa un
> `withdraw` imposible y USDC encerrado en el vault.
>
> - **Announcement**: https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash
> - **Decisión y fecha canonical del repo**: [ADR-0027](../../docs/adr/0027-player-wallet-signing-only-mvp.md)
> - **Migration portal** (referencia): https://wallet.roninchain.com/app/migrating
> - **Privy docs**: https://docs.privy.io/wallets/global-wallets/overview
>
> **Estado actual de CryptoDuels:**
> - **Waypoint está retirado y su validador ya no existe en el árbol.** `apps/worker/src/auth/` contiene `siwe.ts`, `nonce.ts`, `origin-validator.ts` y `safe-compare.ts`; el `WaypointValidator` que vivía en `apps/worker/src/auth/waypoint.ts` se borró el 2026-11-01 por ser código muerto (sin importadores). Lo que sigue en esta skill es **referencia de patrón**, no código implementado.
> - tanto-widget v0.0.5 (NPM) no integra Stash/Privy nativamente: su packument declara peer `viem 2.x`/`wagmi 2.x` y no expone el flujo keyless de Privy ([registry](https://registry.npmjs.org/@sky-mavis/tanto-widget)).
> - El provider Stash/Privy **NO expone un endpoint OIDC/JWKS público**: actúa como auth provider OAuth-compliant con access tokens ES256/SPKI. Ver §10. ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview))
> - **Docs oficiales (2026-11):** `docs.roninchain.com/developer/waypoint` devuelve 404 y el sitemap actual no incluye ninguna página waypoint/stash — el sitio vive bajo `/developers/`; Stash solo se documenta vía Privy ([sitemap](https://docs.roninchain.com/sitemap.xml), [network docs](https://docs.roninchain.com/developers/network/)).
> - En `apps/web/src/wallet/config/wagmi.ts:205` el branch keyless solo se activa si `NEXT_PUBLIC_WAYPOINT_CLIENT_ID` está definida y apunta a `waypointOrigin: https://waypoint.roninchain.com` — ese host ya no firma. Con ADR-0027 esa env var debe quedar **indefinida** en todos los entornos.
>
> **Plan vigente:**
> 1. MVP sin keyless: solo wallets de firma propia (Ronin Wallet vía EIP-6963 + WalletConnect/Reown) — [ADR-0027](../../docs/adr/0027-player-wallet-signing-only-mvp.md).
> 2. tanto-widget se queda **solo** como modal de conexión y fiat on-ramp; ninguna ruta de auth ni de firma depende de su keyless.
> 3. Cuando vuelva el keyless será **con Privy directo** (`@privy-io/react-auth`, hoy no instalado), no con tanto-widget.
> 4. Migrar a wagmi v3 solo cuando tanto-widget publique peer `wagmi: 3.x` — disparador y coste medidos en [ADR-0032](../../docs/adr/0032-wagmi-v3-migration-plan.md).

## 1. What is Stash (Waypoint)

Ronin Stash (formerly Waypoint, formerly Mavis ID, rebranded agosto 2024) es un wallet keyless (MPC) + sistema de cuentas Sky Mavis. Usuarios se autentican via email, Google, Apple o Facebook — sin seed phrase ni extensión de navegador. Dos shards: uno en dispositivo del usuario, otro en servidores Sky Mavis. La clave privada nunca se ensambla completa.

Para CryptoDuels: reduce la fricción de onboarding para usuarios sin crypto previo.

**Nota importante**: Waypoint fue retirado y reemplazado por Stash (Privy). La documentación Skymavis aún referencia "Waypoint" en rutas antiguas; el nombre técnico en la API es "Stash". El flujo keyless que esta sección describe **ya no está disponible** — sirve para entender el modelo de custodia, no para elegir SDK.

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

- Stash/Waypoint = onboarding para usuarios nuevos (social login → address → depositar USDC → duelo) — **pospuesto a post-MVP** (ADR-0027)
- Ronin Wallet = power users con presencia Ronin previa — **única ruta del MVP**
- `@sky-mavis/tanto-widget` = modal de conexión para Ronin Wallet (EIP-6963) + fiat on-ramp; **no** cubre Stash keyless
- Gas Sponsoring: el operador CryptoDuels patrocina gas para que jugadores no necesiten RON

## 4. Setup con tanto-widget (modal de conexión, NO keyless)

`@sky-mavis/tanto-widget` maneja conexión de wallet inyectada (EIP-6963), WalletConnect, RNS y fiat on-ramp. **No** maneja Stash/Privy keyless: su última versión publicada (0.0.5) declara peer `viem 2.x`/`wagmi 2.x` y no integra el flujo de Privy ([registry](https://registry.npmjs.org/@sky-mavis/tanto-widget)).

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

- `clientId` desde Ronin Developer Console (solo necesario si se re-habilita keyless; con ADR-0027 no se define)
- `keylessWalletConfig` habilita el antiguo Stash/Waypoint social login — **rama muerta con Waypoint retirado**; el código sigue en `apps/web/src/wallet/config/wagmi.ts:205` detrás de `NEXT_PUBLIC_WAYPOINT_CLIENT_ID`
- `walletConnectConfig` habilita WalletConnect v2 (ruta móvil del MVP)

**Deep dive:** [waypoint-examples.md](references/waypoint-examples.md) — los ejemplos de validador JWT y headless delegation que contiene están **retirados**; sirven como patrón, no como código a copiar.

---

## 5. Keyless: Privy directo (la única ruta vigente)

El Headless SDK de Waypoint (`delegationAuthorize`, scopes `openid|wallet|email|profile`) **se retiró junto con Waypoint**: no es código legacy útil, es código que no puede autenticar contra un backend apagado. ADR-0027 fija la ruta: keyless post-MVP **con Privy directo**, no con tanto-widget.

| Pieza | Estado hoy | Fuente |
|---|---|---|
| `@privy-io/react-auth` | **no instalado** en `apps/web` — hay que añadirlo antes de que compile | `apps/web/package.json` |
| `@privy-io/react-auth` 3.x — latest **3.52.1** (registry 2026-11-25) | breaking changes en el salto a 3.0 (peer deps, SDK de Solana); guía oficial de migración | [registry](https://registry.npmjs.org/@privy-io%2Freact-auth) · [migration guide](https://docs.privy.io/basics/react/advanced/migrating-to-3.0) |
| SDKs server-side | open source: Node, Go, Ruby, Rust (Java y Python en camino) | https://docs.privy.io/changelogs/product-updates |
| Docs MCP | servidor MCP con la documentación de Privy | https://docs.privy.io/changelogs/product-updates |
| SOC 2 Type II | renovado en marzo de 2026 | https://privy.io/blog/privy-renews-soc-2-type-ii-compliance |

> **Boundary**: añadir Privy directo **no** desbloquea wagmi v3. Son dos decisiones independientes — el peer `wagmi 2.x` lo impone tanto-widget y solo cambia cuando Sky Mavis publique una versión con peer `3.x` ([ADR-0032](../../docs/adr/0032-wagmi-v3-migration-plan.md)).

> Los usos previstos del SDK headless (re-auth in-game sin popup completo) siguen siendo válidos como requisito, pero se implementan con la API de Privy, no con `@sky-mavis/waypoint`.

> **Referencia del modelo de custodia**: Stash usa **Privy Global Wallets** para interoperabilidad cross-app ([overview](https://docs.privy.io/wallets/global-wallets/overview)). Es una feature gated: Dashboard → Global Wallet → My app → **Request access**, con lead-time de aprobación.

---

## 6. Trial Mode (legacy Developer Console)

| Límite | Valor |
|--------|-------|
| Max usuarios (keyless connections) | 200 |
| Max volumen gas total | 50 RON |
| Aprobación requerida | No |

Trial Mode limits son **silenciosos** — el usuario 201 recibe un error genérico. Monitorear en Developer Console. Solo aplica si se re-habilita el keyless con el Developer Console de Sky Mavis.

## 7. Production Upgrade + Redirect URI Allow-List (solo si vuelve el keyless)

> Ninguno de estos pasos está en el camino crítico del MVP (ADR-0027). Se conservan porque el día que vuelva el keyless la configuración ya estará documentada.

1. Developer Console → tu proyecto → **Request Upgrade** → rellenar Reason
2. Sky Mavis revisa en **1 working day** → aprobado: usuarios + gas ilimitados

**Configuración OBLIGATORIA en Console (redirect URLs validadas contra allow-list — convención del proyecto):**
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

> **ERC-1271 (2026-11)**: las wallets con gas sponsorship y las delegadas firman **ERC-1271**, no ECDSA puro; Privy las genera de forma nativa con un único parámetro en la llamada de firma, y el mismo setup cubre Sign-in with Ethereum ([changelog](https://docs.privy.io/changelogs/product-updates), [recipe](https://docs.privy.io/recipes/evm/erc-1271-signatures)). Consecuencia para el worker: la verificación SIWE **no** puede asumir `ecrecover` (§17).

> **Gotcha**: `sponsor_options` en modo "user pays" exige que el asset esté habilitado en el dashboard para el chain específico. Error `400 — asset not configured` si no.

**Referencia**: [Privy — Setting up gas sponsorship](https://docs.privy.io/wallets/gas-and-asset-management/gas/setup)

## 9. Fiat On-Ramp (Privy)

Privy integra fiat on-ramp via el hook `useDepositFunds` de `@privy-io/react-auth` — abre un modal que integra múltiples proveedores.

> **⚠️ `@privy-io/react-auth` NO es una dependencia de este proyecto hoy.** Debe añadirse manualmente (`pnpm add @privy-io/react-auth`) antes de que cualquier código aquí compile. Esta es orientación forward-looking para la migración Stash/Privy.

Proveedores disponibles: **Stripe** (Embedded Components for Crypto Onramp), **MoonPay**, **Meld** (requiere KYB para 50+ monedas). Soporte USD, EUR, AUD, BRL out-of-the-box.

> **Legacy (era Waypoint)**: el deposit legacy `@sky-mavis/waypoint/deposit` (Transak/Ramp/Onmeta) es del modelo anterior a Stash/Privy. No usar en código nuevo.

Mostrar solo cuando `vaultBalance < selectedTierAmount` y hay wallet Stash conectada.

> **Testing**: Stripe onramp soporta `fiat.environment: 'sandbox'` para `depositFunds`. No requiere fondos reales.

**Referencia**: [Privy — Deposit modal](https://docs.privy.io/wallets/funding/use-deposit-funds)

## 10. Verificación de tokens (backend)

**Estado real hoy: el worker no valida JWT de Waypoint.** `apps/worker/src/auth/` tiene `siwe.ts` (SIWE vía `verifySiweMessage`), `nonce.ts`, `origin-validator.ts` y `safe-compare.ts`; el `WaypointValidator` de `apps/worker/src/auth/waypoint.ts` se borró el 2026-11-01 (código muerto, sin importadores). Cualquier ruta de esta skill que cite ese archivo es histórica. `jose` sigue instalado (`6.2.15` exacto) para el día que vuelva el keyless.

Modelo objetivo (cuando se implemente Privy directo, ADR-0027):

| Propiedad | Valor |
|-----------|-------|
| JWKS endpoint | **No existe**: Privy Global Wallets no es un endpoint OIDC/JWKS público ([overview](https://docs.privy.io/wallets/global-wallets/overview)) |
| Issuer | `privy.io` |
| Audience | **App ID de Privy** — no el Client ID del Developer Console |
| Algorithm | **ES256** (ECDSA P-256 + SHA-256) |
| Key source | SPKI copiado del Privy Dashboard → `importSPKI(pem, 'ES256')` con jose |
| Key rotation | No aplica — clave estática del dashboard |

```ts
import { jwtVerify, importSPKI } from 'jose';

const verificationKey = await importSPKI(
  process.env.PRIVY_VERIFICATION_KEY!,  // SPKI del Privy Dashboard
  'ES256'
);
const { payload } = await jwtVerify(token, verificationKey, {
  issuer: 'privy.io',
  audience: process.env.PRIVY_APP_ID!,   // App ID, no Client ID
  clockTolerance: '60s',
});
```

Verificación: [Privy access tokens](https://docs.privy.io/authentication/user-authentication/access-tokens).

> **Claims (2026-11):** el access token Privy es JWT ES256 con claims `sid/sub/iss/aud/iat/exp` y un claim nuevo `app_client_id` — los tokens anteriores pueden no incluirlo, así que **no** se valida su presencia. Alternativa de transporte del token: cookie HTTP-only `privy-token`. ([fuente](https://docs.privy.io/authentication/user-authentication/access-tokens.md))

> **Por qué no hay `createRemoteJWKSet`**: sin endpoint JWKS no hay rotación automática que cachear — la clave viaja por variable de entorno. Si algún día Privy publica un JWKS, ese es el cambio a vigilar, no el issuer.

> **Nota de migración**: cuando se implemente el keyless, revalidar el endpoint de auth contra la documentación de Privy — no asumir el swap del JWKS. El modelo de tokens Privy es un access token JWT ES256 firmado con SPKI desde el dashboard, no un JWKS remoto.

**jose 6.2.10 (2026-08-21):** endurece sin romper API — exige políticas de verificación explícitas, rechaza duraciones inválidas y metadata de clave ausente en JWKS, y rechaza protected header vacío y JWE AAD inválido ([release](https://github.com/panva/jose/releases/tag/v6.2.10)). Sin validadores JWT vivos hoy en el worker (ver §10); aplica cuando vuelva el keyless.

**jose 6.2.12 (2026-09-05):** performance — AES-GCM sin copy, dedup de imports JWKS pendientes, single-signature JWS encode una vez, native encoding. Sin API breaks ([release](https://github.com/panva/jose/releases/tag/v6.2.12)). Importa cuando vuelva el keyless: una clave `importSPKI` cacheada sirve miles de conexiones concurrentes, así la verificación deja de ser el cuello de botella frente al handshake WS.

**jose 6.2.13 (2026-10):** renombró `PEMImportOptions` → `KeyImportOptions`, target ES2022. Sin break para callers de `importSPKI`/`importPKCS8`/`importJWK` ([changelog](https://github.com/panva/jose/blob/main/CHANGELOG.md)).

**jose 6.2.16-6.2.17 (2026-11):** rechazan valores negativos en `maxTokenAge`, `cacheDuration` y `clockTolerance`. El pin real del worker es **`6.2.15` exacto**, por debajo de ese cambio; al subir, `clockTolerance: '60s'` sigue pasando ([changelog](https://github.com/panva/jose/blob/main/CHANGELOG.md)).

**Migración al modelo de tokens Privy:** Privy Global Wallets **no** es un endpoint OIDC público (issuer + JWKS) al que se pueda migrar cambiando la URL: el Privy app del provider, alojado en un subdomain aislado, actúa como **auth provider OAuth-compliant**; los usuarios reciben un **custom access token** y las direcciones wallet se adjuntan al requester app como **cross-app linked accounts**. Toda firma/transacción cross-app exige confirmación explícita del usuario en un popup sobre el subdomain del provider; existe modo provider **read-only** (solo exposición de address) ([Privy docs](https://docs.privy.io/wallets/global-wallets/overview)). Cuando se publique la integración server-side de Stash, revalidar el flow de `POST /auth/waypoint` contra esa documentación — no asumir el swap del JWKS.

## 11. Authentication Flow

| Auth Type | Protocol | Token | Endpoint |
|-----------|----------|-------|----------|
| Stash (Privy) | OAuth/OIDC (post-MVP) | JWT access token (ES256, issuer `privy.io`) | ruta a crear cuando vuelva el keyless |
| Ronin Wallet | SIWE (EIP-4361) | Signed message (ECDSA secp256k1 o ERC-1271) | `apps/worker/src/auth/siwe.ts` |

El MVP usa **solo** el segundo. Ambos resultan en sesión backend con dirección Ronin; con Stash se usaría el `sub` del JWT como address.

**Flujo completo (dual auth retirado: Waypoint + SIWE, hook `useAuthMethod`) en `references/waypoint-examples.md`** — la mitad Waypoint de ese hook está muerta.

> **Deperaciòn CRITICAL**: `@safe-global/siwe` fue **eliminada** del registry npm (404). La verificación SIWE para dApps ya no está mantenida como paquete independiente. Si se usa `@safe-global/siwe` en el proyecto, reemplazar con `viem/siwe` o `@spruceid/siwe-parser`.
>
> `siwe` v3.0.0 en npm depende de `@spruceid/siwe-parser` v3.0.0 y tiene `ethers` como peer dependency — **NO** soporta viem directamente. ([npm](https://registry.npmjs.org/siwe)).

## 12. Ronin L2 Migration — COMPLETADA (12 mayo 2026)

| Evento | Fecha | Chain ID |
|--------|-------|----------|
| Saigon Testnet L2 | 5 febrero 2026 (bloque 45,528,550) | 2021 → **202601** |
| Ronin Mainnet L2 | **12 mayo 2026 (bloque #55577490)** | Permanece **2020** |

> Los valores canon de hoy los da `packages/shared/src/constants/addresses.ts` (`RoninChainId = 2020 | 202601`, espejo tipado en `apps/web/src/contracts/addresses.ts`) — la tabla es historia de la migración, no configuración: no copiar chain IDs a docs ni a skills.

Stack: OP Stack (Optimism + Conduit + EigenDA). ~10h de downtime durante la migración.

**Impacto en CryptoDuels:**
- `chainId` en `keylessWalletConfig`: sin cambio (mainnet sigue en 2020)
- `eth_getLogs`: no puede abarcar rango L1+L2 en una sola call → separar por rango de bloques
- Block times: 100-200ms (15× más rápido que antes)
- **Skynet RPC: SUNSET** → configurar `transports` con terceros (ver §4)
- **RPC oficial**: `https://api.roninchain.com/rpc` — es el default ya cableado en el repo (`apps/web/src/wallet/config/wagmi.ts:190`, `apps/web/src/config/env.ts:71`, `apps/worker/scripts/*`) y está en la allowlist CSP (`apps/web/src/security/csp/csp.ts:33`). Si se usa otro proveedor, hay que añadirlo también a la CSP o las lecturas on-chain fallan en el navegador ([network docs](https://docs.roninchain.com/developers/network/)).
- RON sigue siendo gas token. Gas Sponsoring sin cambios mecánicos.

## 13. Gotchas

1. **Stash migration:** plazo vencido el **2026-10-16**; Waypoint retirado. Una cuenta sin migrar conserva los USDC on-chain pero no puede firmar el `withdraw`. [fuente](https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash)
2. **Sin validador Waypoint:** `apps/worker/src/auth/waypoint.ts` no existe (borrado 2026-11-01). No buscar ni "arreglar" ese archivo; la verificación viva es `siwe.ts`.
3. **JWKS endpoint:** no hay. Privy Global Wallets está gated y no publica JWKS — la clave es un SPKI por variable de entorno. [fuente](https://docs.privy.io/wallets/global-wallets/overview)
4. **Trial Mode:** 200 usuarios / 50 RON, límites silenciosos (solo relevante si se re-habilita el keyless vía Developer Console).
5. **Redirect URI:** configurar en Developer Console ANTES de deploy. No hay wildcard; el mismatch falla con error tipo CORS.
6. **Gas Sponsoring:** solo producción, no testnet; y solo cubre txs firmadas por la wallet del usuario, nunca las del operador.
7. **Multi-injected provider:** tanto-widget maneja EIP-6963 automáticamente — no escribir detección de `window.ethereum` a mano.
8. **tanto-wagmi deprecado:** no usar; tanto-widget 0.0.5+.
9. **Firma ERC-1271:** una wallet patrocinada por Privy puede no ser EOA. El verificador SIWE ya cubre ambos casos (§17); no sustituirlo por `verifyMessage` suelto ni por `ecrecover`.
10. **Proveedor (riesgo):** el incidente Metabase del 2026-08-06 **no** afectó wallet ni auth de Privy (infra segregada en hardware verificable), y SOC 2 Type II sigue vigente (renovado marzo 2026). Dato para `docs/security/threat-model.md`, no para relajar el control: la firma se verifica en backend y el `sub` nunca se acepta sin verificar. ([post-mortem](https://www.privy.io/blog/post-mortem-on-august-6-2026-metabase-security-incident), [SOC 2](https://privy.io/blog/privy-renews-soc-2-type-ii-compliance))
11. **Next.js + pnpm (WalletConnect):** el bundle exige `config.externals.push('pino-pretty','lokijs','encoding')` **y** `resolve.fallback {fs,net,tls:false}` — ya implementado en el bloque webpack de `apps/web/next.config.mjs`; borrarlo rompe el build. Requisito del troubleshooting oficial del tutorial ([tutorial](https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget)).

---

## 14. Anti-Patterns

| Anti-Pattern | Por qué está mal | Correcto |
|-------------|-----------------|---------|
| Omitir `transports` en `getDefaultConfig` | Default Skynet (sunset) → fallo silencioso | Siempre pasar `transports` con RPC tercero |
| Stash/Waypoint address = Ronin Wallet address | Addresses distintas, balances separados | Address del connector activo |
| Verificar JWT contra un JWKS remoto de Privy | No existe endpoint JWKS; inventarlo rompe la verificación | `importSPKI` + `jwtVerify` con clave estática (§10) |
| Asumir EOA en toda firma Stash/Privy | Las wallets patrocinadas firman ERC-1271 | `verifySiweMessage(publicClient, …)` (§17) |
| `verifyMessage` sin `publicClient` en el worker | Descarta wallets smart-contract; el jugador no puede entrar | `verifySiweMessage` con RPC sano |
| Omitir `audience` en JWT verify | Cualquier JWT aceptado | Validar `audience === Privy App ID` |
| Gas Sponsoring sin allowlisting | Sponsorship no se aplica | Enviar contract + function names a Ronin |
| `createDuel` via Stash/Waypoint user | Arquitectura incorrecta | Operador backend envía; usuario solo deposita/retira |
| `@sky-mavis/tanto-wagmi` / `tanto-connect` en proyectos nuevos | tanto-wagmi **DEPRECATED** en NPM (todas las versiones); tanto-connect es dep interna del widget, no API pública | `@sky-mavis/tanto-widget` |
| `tanto-widget` como camino del keyless | No integra Stash/Privy; su peer es `wagmi 2.x` | Privy directo (§5) |
| Fiat on-ramp sin wallet conectada | Sin address destino | Gate tras dirección conectada |
| Ignorar la migración Waypoint→Stash | Plazo vencido 2026-10-16 — el usuario no puede retirar | Exigir wallet de firma propia; keyless solo con Privy |
| Forzar wagmi v3 con `--force`/overrides | tanto-widget usa `useAccount` 101 veces; falla en runtime, no en instalación | Esperar peer `wagmi: 3.x` ([ADR-0032](../../docs/adr/0032-wagmi-v3-migration-plan.md)) |

## 15. tanto-wagmi: DEPRECATED — Legacy Only ⚠️

> **CRITICAL: `@sky-mavis/tanto-wagmi` está DEPRECATED on NPM.**
> "Package no longer supported by Sky Mavis" — ver [NPM](https://www.npmjs.com/package/@sky-mavis/tanto-wagmi).

**No usar en proyectos nuevos.** Referencia legacy: configuración de connectors (roninWallet, waypoint) en wagmi `createConfig`. Migrar a `@sky-mavis/tanto-widget` (§4).

## 16. Keyless y Account Abstraction (ERC-4337)

Waypoint clásico **no era ERC-4337**: EOA estándar vía MPC. Con Privy el límite se difumina: una wallet con gas sponsorship firma **ERC-1271**, es decir se comporta como smart account para verificación, sin paymaster ni bundler propios.

| Característica | Keyless MPC (Waypoint/Stash) | ERC-4337 (AA) |
|----------------|-----------------------------|----------------|
| Tipo de cuenta | EOA, o smart account si la patrocina Privy | Smart contract account |
| Gas sponsoring | Fee sponsorship de Privy / token gas | Paymaster contract |
| Session keys | No nativo | Sí — feature core |
| Atomic batching | No | Sí |
| Bundler/EntryPoint | No aplica | Requiere infra ERC-4337 |

Ronin no tiene EntryPoint oficial en mainnet (2026), sin fuente primaria que lo contradiga. Para el MVP el problema de UX se resuelve sin AA: el operador envía `createDuel` y el jugador solo firma `deposit`/`withdraw`.

## 17. ERC-1271 y SIWE

El backend **no puede asumir `ecrecover` puro**. `apps/worker/src/auth/siwe.ts` verifica con `verifySiweMessage(publicClient, …)`, que auto-detecta EOA (ECDSA) vs smart-contract wallet (ERC-1271 vía `eth_call`). Esa rama no es teórica: Privy firma **ERC-1271** de forma nativa en wallets con gas sponsorship y delegadas, con un único parámetro en la llamada de firma, y el mismo setup cubre Sign-in with Ethereum ([changelog](https://docs.privy.io/changelogs/product-updates), [recipe](https://docs.privy.io/recipes/evm/erc-1271-signatures), [verifySiweMessage](https://viem.sh/docs/siwe/utilities/verifySiweMessage)).

```ts
// apps/worker/src/auth/siwe.ts — EOA + ERC-1271 en una sola llamada
const valid = await verifySiweMessage(publicClient, { message, signature });
```

> **Consecuencia operativa:** el `publicClient` del worker necesita un RPC que responda `eth_call` (`https://api.roninchain.com/rpc`). Sin RPC sano, una wallet ERC-1271 no puede autenticarse aunque la firma sea válida; el fallo es silencioso si se traga la excepción, así que se loguea estructurado con `action`, `playerId`, `timestamp`.

> **Delegation (2026-11):** la única doc de "delegation" vigente en docs oficiales de Ronin es Delegate.xyz — registry `0x00000000000000447e69651d841bd8d104bed493` (mainnet y Saigon), REST `api.delegate.xyz/registry/v2/`, rate limit 25 req/10s. `verifySiweMessage` cubre la rama ERC-1271 sin consultar ese registry; solo hace falta si la app resuelve delegaciones EIP-7702 ella misma ([docs](https://docs.roninchain.com/developers/tools/delegation)).

## 18. Referencias Cruzadas

| Source | Contenido |
|--------|-----------|
| `../frontend-web3/SKILL.md` | Wagmi v2 hooks, USDC approval, wallet connection |
| `../siwe-authentication/SKILL.md` | SIWE flow para Ronin Wallet (EIP-4361 + ERC-1271) |
| `../deploy-ronin/SKILL.md` | Contract addresses, Saigon testnet |
| `../saga-orchestration/SKILL.md` | Deposit/Withdraw saga flows |

**Official docs:**
- Privy Stash / Global Wallets: https://docs.privy.io/wallets/global-wallets/overview
- Privy SDK 3.0 migration: https://docs.privy.io/basics/react/advanced/migrating-to-3.0
- Privy access tokens: https://docs.privy.io/authentication/user-authentication/access-tokens
- Privy ERC-1271: https://docs.privy.io/recipes/evm/erc-1271-signatures
- Privy access tokens (claims + cookie `privy-token`): https://docs.privy.io/authentication/user-authentication/access-tokens
- Delegate.xyz on Ronin (única doc de delegation vigente): https://docs.roninchain.com/developers/tools/delegation
- Privy gas sponsorship: https://docs.privy.io/wallets/gas-and-asset-management/gas/setup
- privy.io changelog (server SDKs, MCP, SOC 2): https://docs.privy.io/changelogs/product-updates
- tanto-widget packument (peers reales): https://registry.npmjs.org/@sky-mavis/tanto-widget
- tanto-widget tutorial: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget
- Ronin network / RPC: https://docs.roninchain.com/developers/network/
- RPC providers: https://docs.roninchain.com/developers/tools/node-providers
- L2 migration: https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum
- Waypoint→Stash: https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash (las guías `docs.skymavis.com/mavis/ronin-waypoint/*` describen el producto retirado)
- Migration portal: https://wallet.roninchain.com/app/migrating
- Repo: [ADR-0027](../../docs/adr/0027-player-wallet-signing-only-mvp.md), [ADR-0032](../../docs/adr/0032-wagmi-v3-migration-plan.md)
