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
    verified: "2026-09-29"
    last_refresh: "2026-09-29"
---

> **Verificado 2026-09-29** (pin sync — viem ^2.56.7, jose ^6.2.12, tanto-widget ^0.0.5).
> **CRITICAL: Ronin Waypoint → Ronin Stash (Privy) deprecation.
> Waypoint fue reemplazado por Ronin Stash, powered by Privy (anuncio 16 jun 2026). Deadline: **30 September 2026** (extendido desde el 16-sep el 18-ago-2026) — después de esta fecha los NFTs, tokens y activos on-chain de Waypoint se pierden para siempre — los usuarios deberán migrar a Stash o seed phrase wallets. ([announcement](https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash), [deadline extension](https://x.com/TheRoninRadio/status/2091194686388232668))
> Referencia Privy: ([docs](https://docs.privy.io/wallets/global-wallets/overview)).
> tanto-widget **0.0.6** published on GitHub (fix Saigon chainId) — **still not on NPM** as of 2026-09-22 (latest NPM: 0.0.5). Proyecto tiene `^0.0.5`. ([release](https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6)), ([NPM latest](https://www.npmjs.com/package/@sky-mavis/tanto-widget)).
> tanto-wagmi **0.0.11** — **DEPRECATED on NPM** ("Package no longer supported by Sky Mavis"), ([NPM](https://www.npmjs.com/package/@sky-mavis/tanto-wagmi)). tanto-connect **0.0.22** — **deprecated**, ([release note](https://github.com/skymavis/tanto-kit/releases/tag/tanto-connect%2F0.0.22)). viem project pin **`^2.56.7`** (apps/web + packages/shared). 2.57.0 (2026-09-29) introduce BREAKING entrypoint rejections: `viem/abi`, `viem/contract`, `viem/public`, `viem/wallet` ya no se pueden importar directamente — usar desde `viem` root o `viem/actions` ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.0), [migration guide](https://github.com/wevm/viem/blob/main/site/pages/docs/migration-guide.mdx)). No afecta a CryptoDuels con `^2.56.7` (el next bump a 2.57.x requerirá ajustar imports de `viem/*` si los hubiera). 2.56.x: 2.56.2 isHash odd-length hex fix + hexToBigInt/hexToNumber fix ([release](https://github.com/wevm/viem/releases/tag/viem%402.56.2)); 2.56.3 Tempo Zone + Multisig chain inference ([release](https://github.com/wevm/viem/releases/tag/viem%402.56.3)); 2.56.8 (2026-09-18) y 2.56.9 (2026-09-24) dentro del range `^2.56.7` — sin breaking ([releases](https://github.com/wevm/viem/releases)). jose project pin **`^6.2.12`** (apps/worker) — latest 6.2.12 (2026-09-05) con AES-GCM sin copy, JWKS dedup, native encoding. ([release](https://github.com/panva/jose/releases/tag/v6.2.12), [npm](https://registry.npmjs.org/jose/latest)). wagmi **2.x** (proyecto — v3 breaking: `useAccount`→`useConnection`, migración pendiente). Ronin Account — documentación será deprecada pronto, ([overview](https://docs.skymavis.com/mavis/ronin-account/overview)).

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
| Algorithm | **RSA** (`"kty":"RSA"`) — los keys reales devueltos por el endpoint son RSA; la documentación de ejemplo de Skymavis muestra EC P-256 pero el JWKS vivo devuelve claves RSA con kids `018fc914-2a28-72c5-800c-66a4232b7e39` y `018fc914-c950-7851-800c-a036c436d85d` ([endpoint](https://waypoint.roninchain.com/.well-known/jwks.json), [docs overview](https://docs.skymavis.com/mavis/ronin-waypoint/overview)) |
| Key rotation | Cada 6 semanas (grace period 7 días) |

```ts
import { createRemoteJWKSet, jwtVerify } from 'jose';

// jose auto-caches keys; cooldownDuration = min interval between refreshes
// NOTE: JWKS endpoint returns RSA keys (kty: RSA). EC P-256 in example docs
// is inaccurate — the live endpoint uses RSA-SHA256.
const jwks = createRemoteJWKSet(new URL('https://waypoint.roninchain.com/.well-known/jwks.json'), {
  cooldownDuration: 30_000,
});

const { payload } = await jwtVerify(token, jwks, {
  issuer: 'https://id.skymavis.com',
  audience: clientId, // Developer Console CLIENT ID — never omit
  clockTolerance: '60s',
  // Explicit algorithm policy — RSA keys only (not EC P-256 from example docs)
  algorithms: ['RS256'],
});
```

Ver implementación completa en `references/waypoint-examples.md` (§waypoint-jwt-validator.ts).

**jose 6.2.10 (2026-08-21):** endurece sin romper API — exige políticas de verificación explícitas, rechaza duraciones inválidas y metadata de clave ausente en JWKS, y rechaza protected header vacío y JWE AAD inválido ([release](https://github.com/panva/jose/releases/tag/v6.2.10)). El proyecto ya está en `^6.2.12` (`apps/worker`); regression-checkear `WaypointValidator` y `apps/worker/src/auth/waypoint.test.ts` tras cualquier bump.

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

1. **Stash migration deadline:** Sep 30 2026. Waypoint deprecado. [fuente](https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash)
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