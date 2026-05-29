---
name: ronin-waypoint-integration
description: >-
  Ronin Waypoint (keyless wallet) integration for CryptoDuels.
  Setup con tanto-widget 0.0.4/tanto-wagmi 0.0.11, post-L2 RPC config (Skynet sunset),
  Trial Mode, production upgrade, fiat on-ramp, Gas Sponsoring,
  backend JWT validation (JWKS, 6-week rotation), Headless SDK delegation,
  createAccountOnConnect (Builder Revenue Share Program), TantoEmbeddedWidget, useTantoModal,
  RNS hooks (useRnsName/useRnsAddress), Ronin L2 mainnet (12-may-2026), Waypoint vs Ronin Wallet.
  Triggers: Waypoint, keyless, social login, Gas Sponsoring, fiat on-ramp,
  trial mode, Developer Console, JWKS, keylessWalletConfig, HeadlessClient.
trigger: "cuando se integra Ronin Waypoint o se configura Gas Sponsoring"
scope: frontend
auto_invoke:
  - "Integrating Ronin Waypoint keyless wallet"
  - "Configuring Gas Sponsoring for Waypoint users"
  - "Setting up fiat on-ramp deposit flow"
  - "Validating Waypoint JWT tokens on backend"
  - "Headless SDK delegation authorize"
  - "Post-Skynet RPC migration config"
  - "Ronin Referral Program createAccountOnConnect"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/wallet/**"
    - "**/auth/**"
    - "**/*waypoint*"
    - "**/*tanto*"
  priority: 75
  verified: "2026-05-29"
  last_refresh: "2026-05-29"
  versions:
    tanto-widget: "0.0.4"
    tanto-wagmi: "0.0.11"
    tanto-connect: "0.0.21 (deprecated for new projects)"
---

> **Verificado 2026-05-29** (refresh deep `web3`): Versiones actuales: `tanto-widget@0.0.4`, `tanto-wagmi@0.0.11` — sin cambios desde 2026-05-22, tanto-kit última actividad en repositorio febrero 2026. Deltas: `TantoProvider` acepta `disableProfile` y `customThemeToken`; `useTantoModal` hook para control programático del modal; `TantoConnectButton` soporta render prop pattern; Builder Revenue Share actualizado a "up to 10%"; `clientId` required cuando `createAccountOnConnect: true`. EIP-1271: Waypoint sigue siendo EOA — §17 sin cambios.

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files upfront. Load `references/waypoint-examples.md` sólo al implementar código Waypoint SDK.

# Ronin Waypoint Integration

## 1. What is Waypoint

Ronin Waypoint (formerly Mavis ID, rebranded agosto 2024) es un wallet keyless (MPC) + sistema de cuentas Sky Mavis. Usuarios se autentican via email, Google, Apple o Facebook — sin seed phrase ni extensión de navegador. Dos shards: uno en dispositivo del usuario, otro en servidores Sky Mavis. La clave privada nunca se ensambla completa.

Para CryptoDuels: reduce la fricción de onboarding para usuarios sin crypto previo.

## 2. Waypoint vs Ronin Wallet

| Feature | Ronin Waypoint (Keyless) | Ronin Wallet (Seed Phrase) |
|---------|--------------------------|----------------------------|
| Login method | Email / Google / Apple / Facebook | Secret recovery phrase |
| Private key accessible | No | Yes |
| Browser extension required | No | Yes (or mobile app) |
| Gas Sponsoring eligible | Yes | No |
| In-app transaction UX | Popup (no redirect) | Extension popup or WalletConnect |
| Custodial model | Semi-custodial (MPC shards) | Self-custodial |
| Same address as extension wallet | No — distinct address | Yes |

> **Critical gotcha:** La dirección Waypoint y la de Ronin Wallet son DISTINTAS aunque pertenezcan a la misma cuenta Sky Mavis. Los balances son separados.

## 3. CryptoDuels Use Case

- Waypoint = onboarding para usuarios nuevos (social login → address → depositar USDC → duelo)
- Ronin Wallet = power users con presencia Ronin previa
- Ambos conectan via `@sky-mavis/tanto-widget` — superficie de integración única
- Gas Sponsoring: el operador CryptoDuels patrocina gas para que jugadores no necesiten RON

## 4. Setup con tanto-widget (ruta primaria)

Install:
```bash
pnpm add wagmi viem@2.x @tanstack/react-query @sky-mavis/tanto-widget
```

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
});
```

> `transports` es una opción Wagmi estándar que `getDefaultConfig` pasa directamente a `createConfig`. Si se omite, usa `chain.rpcUrls.default` — que puede apuntar a Skynet (sunset) → **siempre especificar**.

### keylessWalletConfig Parameters

| Param | Required | Notes |
|-------|----------|-------|
| `clientId` | Yes | Developer Console → Wallet & Authentication → CLIENT ID |
| `chainId` | Yes | `2020` mainnet, `202601` Saigon testnet |
| `waypointOrigin` | No | Default `https://waypoint.roninchain.com` |
| `popupCloseDelay` | No | ms antes de cerrar popup post-tx |
| `enable` | No | Default `true`; `false` para deshabilitar Waypoint connector |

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

### Opciones de config en TantoProvider

| Opción | Tipo | Descripción |
|--------|------|-------------|
| `hideConnectSuccessPrompt` | `boolean` | Oculta la animación de éxito (1.5s) tras conectar |
| `disableProfile` | `boolean` | Deshabilita el modal de perfil al hacer click en la dirección conectada |
| `initialChainId` | `number` | Cadena inicial; usar `2020` (mainnet) o `202601` (Saigon L2) |
| `createAccountOnConnect` | `boolean` | Crea Ronin Account automáticamente al conectar (requiere `clientId`) |
| `clientId` | `string` | Required cuando `createAccountOnConnect: true` |
| `customThemeToken` | `object` | Personaliza colores/estilos del widget |

### TantoProvider con theming

```tsx
<TantoProvider
  customThemeToken={{
    colorPrimary: '#your-brand-color',
    // ver docs para tokens disponibles
  }}
  config={{ hideConnectSuccessPrompt: true }}
>
```

### useTantoModal (control programático)

Controla el modal de conexión sin botón flotante:

```ts
import { useTantoModal } from '@sky-mavis/tanto-widget';

const { openModal, closeModal } = useTantoModal();

// Abrir desde cualquier evento
<button onClick={openModal}>Conectar wallet</button>
```

Útil cuando se usa `TantoProvider` sin `TantoConnectButton`, por ejemplo en onboarding custom.

### createAccountOnConnect (Builder Revenue Share Program)

Parámetro opcional en `TantoProvider.config`. Crea automáticamente una Ronin Account al conectar. Requerido para inscribirse en el **Builder Revenue Share Program** (hasta **10%** de revenue por transacciones on-chain de usuarios referidos, pagado semanalmente en RON/AXS/USDC).

```tsx
<TantoProvider
  config={{
    clientId: process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID!,
    initialChainId: 2020,
    createAccountOnConnect: true, // requiere clientId
  }}
>
```

> **CryptoDuels decision:** evaluar post-MVP. Requiere aprobación como partner de Ronin. La comisión aplica solo a transacciones on-chain del usuario vía Ronin (NFT trading, swaps, etc.) — **no** aplica a depósitos USDC en el Vault. Tracking via Developer Console.

### TantoConnectButton — Render Prop Pattern

`TantoConnectButton` soporta render prop para botón completamente custom:

```tsx
import { TantoConnectButton } from '@sky-mavis/tanto-widget';

<TantoConnectButton>
  {({ isConnected, showModal, address, rns, chainId }) =>
    isConnected ? (
      <span>{rns ?? address}</span>
    ) : (
      <button onClick={showModal}>Conectar</button>
    )
  }
</TantoConnectButton>
```

Props disponibles: `isConnected`, `showModal`, `address`, `rns` (nombre RNS si existe), `chainId`.

### TantoEmbeddedWidget

Alternativa a modal para embed directo del selector de wallets en página (sin botón flotante):

```tsx
import { TantoEmbeddedWidget } from '@sky-mavis/tanto-widget';

<TantoEmbeddedWidget />
```

Útil para páginas de onboarding dedicadas. CryptoDuels puede usarlo en `/welcome`.

### RNS Hooks

Tanto Widget expone hooks para Ronin Name Service integrados:

```ts
import { useRnsName, useRnsAddress } from '@sky-mavis/tanto-widget';

const { data: rnsName } = useRnsName({ address: '0x...' });     // address → "alice.ron"
const { data: rnsAddress } = useRnsAddress({ name: 'alice.ron' }); // "alice.ron" → address
```

Usar en UI para mostrar nombre legible en lugar de dirección hex.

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

### Headless SDK (`@sky-mavis/waypoint` directo)

Para flows de auth custom. Usa `HeadlessClient` y `delegationAuthorize`:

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

## 6. Trial Mode

| Límite | Valor |
|--------|-------|
| Max usuarios (keyless connections) | 200 |
| Max volumen gas total | 50 RON |
| Aprobación requerida | No |

Trial Mode limits son **silenciosos** — el usuario 201 recibe error genérico. Monitorear en Developer Console.

## 7. Production Upgrade + Redirect URI Allow-List

1. Developer Console → tu proyecto → **Request Upgrade** → rellenar Reason
2. Sky Mavis revisa en **1 working day** → aprobado: usuarios + gas ilimitados

**Configuración OBLIGATORIA en Console (CLAUDE.md: "Redirect URLs validadas contra allow-list"):**
- Wallet & Authentication → Initialize
- **Redirect URI**: `https://cryptoduels.gg/auth/callback` + `http://localhost:3000/auth/callback`
- **Origin URI**: `https://cryptoduels.gg`
- Token Expire Duration: `3600s`

> La Redirect URI debe coincidir EXACTAMENTE con la que se pasa en `redirectUrl` del SDK. Un mismatch falla silenciosamente con error CORS-like.

## 8. Gas Sponsoring

Operador CryptoDuels patrocina gas para que usuarios Waypoint nunca necesiten RON.

| Tipo | Financiado por | Quién configura |
|------|----------------|----------------|
| Global | Ronin | Ronin (5 txs gratis por nuevo usuario) |
| Local Studio | Studio + Ronin (50/50 o studio 100%) | Studio via Ronin template |

Flujo: Waypoint verifica elegibilidad → Local Studio → Global → usuario paga.

> **Fallback automático:** si el payer wallet tiene saldo `< 0.02 RON`, el sistema ignora el Local Studio y cae directo a Global sponsorship. Monitorear saldo del payer wallet para evitar degrades silenciosos.

**Scope para CryptoDuels:** cubrir `depositUSDC()` y `withdraw()` en Vault contract.

> Gas Sponsoring solo cubre txs firmadas por el usuario Waypoint. `createDuel` lo envía el operador backend — no aplica.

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

Mostrar solo cuando `vaultBalance < selectedTierAmount` y hay dirección Waypoint conectada. Ver `references/waypoint-examples.md` → `waypoint-deposit.tsx`.

## 10. JWT Validation (Backend)

| Propiedad | Valor |
|-----------|-------|
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` |
| Issuer | `https://id.skymavis.com` |
| Audience | Tu Client ID del Developer Console |
| Algorithm | EC P-256 (`"kty":"EC"`, `"crv":"P-256"`) |
| Key rotation | Cada 6 semanas (grace period 7 días) |

```ts
import jwksClient from 'jwks-rsa';
const client = jwksClient({
  jwksUri: 'https://waypoint.roninchain.com/.well-known/jwks.json',
  cache: true,
  cacheMaxAge: 3 * 24 * 60 * 60 * 1000, // 3 días — bajo el grace period de 7d
  rateLimit: true,
  jwksRequestsPerMinute: 5,
});
```

Ver implementación completa en `references/waypoint-examples.md` → `waypoint-jwt-validator.ts`.

## 11. Authentication Flow

| Auth Type | Protocol | Token | Endpoint |
|-----------|----------|-------|----------|
| Waypoint | OAuth/OIDC | JWT ID token | `POST /auth/waypoint` |
| Ronin Wallet | SIWE (EIP-4361) | Signed message | `POST /auth/siwe` |

Ambos resultan en sesión backend con dirección Ronin. Usar `sub` del JWT como address Waypoint.

Flujo completo en `references/waypoint-examples.md` → `waypoint-auth-flow.ts`.

## 12. Ronin L2 Migration — COMPLETADA (12 mayo 2026)

| Evento | Fecha | Chain ID |
|--------|-------|----------|
| Saigon Testnet L2 | 5 febrero 2026 (bloque 45,528,550) | 2021 → **202601** |
| Ronin Mainnet L2 | **12 mayo 2026 (bloque #55577490)** | Permanece **2020** |

Stack: OP Stack (Optimism + Conduit + EigenDA). ~10h de downtime durante la migración.

**Impacto en CryptoDuels:**
- `chainId` en `keylessWalletConfig`: sin cambio (mainnet sigue en 2020)
- `eth_getLogs`: no puede abarcar rango L1+L2 en una sola call → separar por rango de bloques
- Block times: ~2s (~1.5× más rápido que los ~3s pre-L2; 100-200ms era el target de marketing, no la cadencia desplegada)
- **Skynet RPC: SUNSET** → configurar `transports` con terceros (ver §4)
- RON sigue siendo gas token. Gas Sponsoring sin cambios mecánicos.

## 13. Gotchas

| Gotcha | Impacto | Mitigación |
|--------|---------|-----------|
| Skynet RPC en sunset | `http()` sin URL usa Skynet → puede fallar | Siempre pasar `transports` con URL tercero |
| Trial Mode limit silencioso | Usuario 201 → error genérico | Monitorear Console; mostrar mensaje "beta capacity" |
| Waypoint address ≠ Ronin Wallet address | Misma cuenta, 2 addresses diferentes | Usar address del connector activo |
| Redirect URI mismatch | Auth falla silenciosamente | Registrar prod + localhost en Console |
| JWKS cache invalidation | Key expira 7 días post-rotación | Cache TTL ≤ 3 días; loggear `kid` mismatches |
| Gas Sponsoring solo cubre txs usuario | `createDuel` (operador) no cubierto | Operador paga su propio gas |
| `ronin:` prefix en deposit address | Ramp falla sin él | `ronin:${address.replace(/^0x/, '')}` |
| Token expiry 1h por default | Sesión larga expira mid-game | Silent re-auth antes de expirar |
| `wallet` scope omitido | Auth sin wallet keyless | Siempre incluir `wallet` scope |
| Client shard loss (Headless) | Re-auth desde cero | Persistir `clientShard` en localStorage |
| Next.js + pnpm `pino-pretty` error | Build falla en WalletConnect deps | Añadir webpack externals |
| `eth_getLogs` cross L1/L2 | Datos incompletos | Separar queries por rango de bloques |
| Payer wallet saldo < 0.02 RON | Local sponsorship silenciosamente ignorado → cae a global | Monitorear saldo payer wallet; alertar cuando < 0.5 RON |

## 14. Anti-Patterns

| Anti-Pattern | Por qué está mal | Correcto |
|-------------|-----------------|---------|
| Omitir `transports` en `getDefaultConfig` | Default Skynet (sunset) → fallo silencioso | Siempre pasar `transports` con RPC tercero |
| Waypoint address = Ronin Wallet address | Addresses distintas, balances separados | Address del connector activo |
| JWKS fetch por request | Rate limits + latencia | `jwks-rsa` con `cache: true` |
| Omitir `audience` en JWT verify | Cualquier JWT Waypoint aceptado | Validar `audience === clientId` |
| Gas Sponsoring sin allowlisting | Sponsorship no se aplica | Enviar contract + function names a Ronin |
| `createDuel` via Waypoint user | Arquitectura incorrecta | Operador backend envía; usuario solo deposita/retira |
| `@sky-mavis/tanto-connect` para proyectos nuevos | Deprecated — última versión 0.0.21, sin desarrollo activo | `@sky-mavis/tanto-widget@0.0.4` o `tanto-wagmi@0.0.11` |
| Fiat on-ramp sin wallet conectada | Sin address destino | Gate tras dirección conectada |

## 15. tanto-wagmi: Alternativa Low-Level

Para equipos que necesitan control total sobre wagmi `createConfig` sin la capa widget. Usa `roninWallet()` y `waypoint()` connectors directamente en `createConfig` — sin `TantoProvider`, sin UI widget incluida. Ver implementación completa en `references/waypoint-examples.md` → `tanto-wagmi-config.ts`.

**CryptoDuels**: usar tanto-widget (§4) para MVP. tanto-wagmi es alternativa si se abandona el widget de Sky Mavis.

## 16. Waypoint vs Account Abstraction (ERC-4337)

Waypoint **NO es ERC-4337**. Es EOA estándar vía MPC.

| Característica | Waypoint (MPC) | ERC-4337 (AA) |
|----------------|----------------|----------------|
| Tipo de cuenta | EOA estándar | Smart contract account |
| Gas sponsoring | Ronin Gas Sponsoring (custom) | Paymaster contract |
| Session keys | No nativo | Sí — feature core |
| Atomic batching | No | Sí |
| Bundler/EntryPoint | No aplica | Requiere infra ERC-4337 |

Ronin no tiene EntryPoint oficial en mainnet (2026). Para CryptoDuels MVP, Waypoint cubre el 95% del problema de UX sin complejidad AA.

## 17. ERC-1271 y SIWE

Waypoint es **EOA** → firmas ECDSA secp256k1 normales. El backend SIWE verifica con `ecrecover` sin código especial:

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

## 18. Reference Map

| File | Contents |
|------|----------|
| `references/waypoint-examples.md` | Config, JWT validator, deposit component, auth flow, headless delegation |
| `../frontend-web3/SKILL.md` | Wagmi v2 hooks, USDC approval |
| `../siwe-authentication/SKILL.md` | SIWE flow para Ronin Wallet |
| `../deploy-ronin/SKILL.md` | Contract addresses, Saigon testnet |

**Official docs:**
- Setup: https://docs.skymavis.com/mavis/ronin-waypoint/guides/get-started
- JWT validation: https://docs.skymavis.com/mavis/ronin-waypoint/guides/validate-token
- Gas sponsoring: https://docs.skymavis.com/mavis/ronin-waypoint/guides/sponsor-gas
- Deposit SDK: https://docs.skymavis.com/mavis/ronin-waypoint/reference/web-utilities-sdk
- tanto-widget: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget
- tanto-wagmi: https://www.npmjs.com/package/@sky-mavis/tanto-wagmi
- tanto-kit GitHub: https://github.com/skymavis/tanto-kit
- Builder Revenue Share Program: https://docs.skymavis.com/mavis/ronin-account/explanation/ronin-wallet-referral
- Builder Revenue Share blog: https://blog.roninchain.com/p/builder-revenue-share-program
- RPC providers: https://docs.roninchain.com/developers/tools/node-providers
- L2 migration: https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum

**Versiones verificadas (2026-05-29):**
- `@sky-mavis/tanto-widget`: 0.0.4
- `@sky-mavis/tanto-wagmi`: 0.0.11
- `@sky-mavis/tanto-connect`: 0.0.21 (deprecated para proyectos nuevos)
- `@sky-mavis/waypoint`: ver npm para última sub-versión
