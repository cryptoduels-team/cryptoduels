# CryptoDuels — Referencia del Ecosistema Ronin

> **Clase: F (ficha técnica)** · Versión **2.0** · **Revisión 2026-10-26**
>
> **Qué está verificado y cuándo.** Los datos de cadena (modelo de gas, coste real de VRF, offset,
> direcciones) se midieron el **2026-10-20**. Las cuatro contradicciones internas corregidas en la
> revisión del **2026-10-26** son de este documento, no de la cadena.
>
> **Revisión 2026-10-26:** corregidas **cuatro contradicciones internas** que este documento tenía
> consigo mismo y con decisiones ya aceptadas. Detalle en «Erratas corregidas» al final.
>
> **Clase F, no norma:** las direcciones, los precios del gas y los costes medidos cambian con cada
> despliegue y con cada plan. La política de red y de fases vive en
> [`PHASES.md`](PHASES.md) (clase N). La clasificación está definida en
> [`docs/README.md`](../README.md).

## Chain Data (2026)

| Aspecto | Mainnet | Testnet (Saigon) |
|---------|---------|------------------|
| **Chain ID** | 2020 | 202601 |
| **RPC HTTP** | `https://api.roninchain.com/rpc` | `https://saigon-testnet.roninchain.com/rpc` |
| **RPC WebSocket** | `wss://api-gateway.skymavis.com/rpc/socket` | `wss://api-gateway.skymavis.com/rpc/testnet-socket` |
| **Explorer** | `https://app.roninchain.com` | `https://saigon-app.roninchain.com` / `https://saigon-explorer.roninchain.com` |
| **Gas (post-L2 hardfork 2026-05-12)** | EIP-1559 OP Stack: `priority_fee` floor 20 gwei + `base_fee` dinámica (starts 1 gwei). NO hardcodear — usar `provider.getFeeData()` | Mismo modelo |
| **Consensus** | DPoS (22 validators: 12 governing + 10 rotating) | DPoS |
| **EVM** | OP Stack · EVM target `prague` (medido, ver abajo) | OP Stack |
| **Bloques** | ~2s post-L2 (era ~3s pre-hardfork) | ~2s |
| **Finalidad** | ~6 segundos | ~6 segundos |

> **Resuelto (2026-10-25) — la discrepancia era real y el arreglo cambió el compilador.**
> Este documento afirmaba EVM `osaka` mientras `hardhat.config.ts` compilaba con solc 0.8.28 sin fijar
> `evmVersion`. Ambos datos eran incompatibles: **solc 0.8.28 rechaza `--evm-version osaka`** (verificado
> ejecutando el binario), así que `foundry.toml`, que declaraba justo ese par (`solc 0.8.28` + `osaka`),
> no podía compilar.
>
> Medición sobre Saigon, bloque **56.833.230**, vía `eth_getBlockByNumber`: las cabeceras llevan
> `requestsHash` (EIP-7685, **Prague**), además de los campos de Cancun (`blobGasUsed`, `excessBlobGas`,
> `parentBeaconBlockRoot`) y `withdrawalsRoot` (Shanghai). Es decir: **la cadena ejecuta al menos Prague**.
> `osaka` **no se puede demostrar** desde las cabeceras porque no añade ningún campo de bloque nuevo;
> lo único que lo delataría es el opcode `CLZ` (EIP-7939).
>
> Decisión (ADR-0028): solc **0.8.38** y `evmVersion: "prague"` explícito en Hardhat y Foundry. El salto
> de versión no fue por el EVM sino por **SOL-2026-7**, un bug de optimizador que afecta a 0.8.19–0.8.37
> y se corrige en 0.8.38; este proyecto lo cumplía todo (`viaIR` + optimizador). Ver
> [ADR-0028](../adr/0028-solc-0.8.38-and-prague-evm.md).

## Contratos Clave

### VRF (Verifiable Random Function)
- **Coordinator Mainnet**: `0x16a62a921e7fec5bf867ff5c805b662db757b778`
- **Coordinator Testnet**: `0xa60c1e07fa030e4b49eb54950adb298ab94dd312`
- **Coste real (medido 2026-10-20)**: **0,2043 RON por request** con `gasPrice = basefee + offset(30 gwei)` = 31 gwei. Equivale a **~$0,0118 con RON a $0,0579**. Desglose: service charge **0,1702 RON** (fijo de $0,01 convertido por el oráculo) + gas de callback **0,0341 RON** (1,1 M gas × 31 gwei). El service charge domina el fee: 83 % del total.
- **No fiarse de las cifras históricas de este documento**: decía «~0,02 RON (~$0,08)», que era solo gas del modelo pre-hardfork (22 gwei) y convertía a ~$4,00/RON. Ambas cosas eran falsas a la vez; ver la errata en [ECONOMY.md](ECONOMY.md#coste-marginal-por-duelo-medido-2026-10-20).
- **Callback**: El VRF Coordinator llama `rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed)` en el contrato. Internamente, `VRFConsumer` base contract routea a `_fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed)` que es la función **internal override** que debemos implementar.
- **Request**: Llamar `_requestRandomness(msg.value, callbackGasLimit, gasPriceToFulfill, sender)` — retorna `bytes32 reqHash`
- **Coste detallado**: `estimate_random_fee = service_charge ($0.01 USD en RON) + fulfillment_gas_fee (gasPrice × (callbackGas + 500_000))`. Verificado contra el coordinador: el fee es lineal en `gasPrice` con pendiente 1,1 M gas y término constante de $0,01. `estimateRequestRandomFee(callbackGasLimit, gasPrice)` lo devuelve sin enviar transacción.
- **Gas recomendado (PRE-hardfork, INVÁLIDO)**: `callbackGasLimit = 500_000`, `gasPrice = basefee * 2 + 20 GWEI` — esta fórmula asumía floor 20 gwei sobre base_fee, eliminado en el hardfork L2 2026-05-12. RECALIBRAR antes de mainnet usando el modelo OP Stack: `priority_fee` mínimo 20 gwei + `base_fee` dinámico desde 1 gwei.
- **Ejemplo PRE-hardfork (22 GWEI total) ~0.0175 RON**: post-hardfork el coste base es mucho menor (base_fee ~1 gwei), pero el priority_fee mínimo de 20 gwei domina. Re-medir con `eth_feeHistory` antes de fijar.
- **Quién paga**: quien llama a `_requestRandomness` envía el fee con `msg.value` en la misma transacción. **El contrato consumidor no necesita balance de RON** — bajo ADR-0022 el vault nunca retiene RON y el `msg.value` lo pone el jugador que se une.
- **Refund**: el coordinador devuelve el sobrante del `msg.value` al llamante. **Verificado (2026-10-21, checklist A21)**: `refundAddr` es siempre la EOA que pagó la fee — nunca el vault — así que el reembolso no puede quedarse dentro. Cubierto por `contracts/test/invariants/vrf-refund-native-zero.test.ts`.
- **GitHub**: https://github.com/ronin-chain/ronin-random-beacon
- **Docs**: https://docs.roninchain.com/developers/tools/vrf

### USDC (Bridged via Chainlink CCIP)
- **Contrato Mainnet**: `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`
- **Contrato Testnet (Saigon)**: `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77`
- **Decimales**: 6
- **Tipo**: CCIP Bridged (Chainlink Cross-Chain)
- **Riesgo**: Al ser bridged (no nativo), un exploit en el bridge CCIP podría causar depeg

### WRON (Wrapped RON)
- **Contrato**: `0xe514d9deb7966c8be0ca922de8a064264ea6bcd4`

### Oracles (Price Feeds)

| Oracle | Contrato | Red | Notas |
|--------|----------|-----|-------|
| **Pyth** | `0x2880aB155794e7179c9eE2e38200202908C17B43` | Mainnet | Pull oracle, 400ms updates, crypto/forex/commodities |
| **Pyth** | `0xEbe57e8045F2F230872523bbff7374986E45C486` | Saigon | SDK: `@pythnetwork/pyth-sdk-solidity` |
| **Chainlink RON/USD** | `0x0B6074F21488B95945989E513EFEA070096d931D` | Mainnet | `AggregatorV3Interface.latestRoundData()` |

- Full list Chainlink feeds: https://docs.chain.link/data-feeds/price-feeds/addresses?network=ronin
- Full list Pyth feeds: https://pyth.network/developers/price-feed-ids

### Katana DEX (Swap)
- **V3** (actual): concentrated liquidity, multiple fee tiers
- Fee tiers: **0.01%** (stablecoins como USDC/RON), **0.3%** (standard), **1%** (alta volatilidad)
- V2 legacy: 0.3% total (0.25% LP + 0.05% Treasury)
- Smart order router agrega V2 + V3, soporta multi-hop
- **SDK**: https://github.com/skymavis/katana-sdk
- **No hay router address publicada en docs** — obtener del explorer o SDK

### RPC con API Key (Sky Mavis Gateway)
- **HTTP Mainnet**: `https://api-gateway.skymavis.com/rpc`
- **HTTP Archive**: `https://api-gateway.skymavis.com/rpc/archive`
- **WS Mainnet**: `wss://api-gateway.skymavis.com/rpc/socket`
- **WS Testnet**: `wss://api-gateway.skymavis.com/rpc/testnet-socket`
- **Auth**: Header `X-API-Key: YOUR_KEY` o query `?apikey=YOUR_KEY`
- **Rate limits**: HTTP 100 req/s, 140k/día. WebSocket 10 req/s, 100/día.
- API key se obtiene de `developers.roninchain.com/console` (Project Info > Key)
- Método especial Ronin: `ronin_getTransactionBySenderAndNonce`

### Tokens de Test en Saigon
| Token | Address (Saigon) |
|-------|-----------------|
| USDC | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| WETH | `0x29c6f8349a028e1bdfc68bfa08bdee7bc5d47e16` |
| AXS | `0x3c4e17b9056272ce1b49f6900d8cfd6171a1869d` |
| SLP | `0x82f5483623d636bc3deba8ae67e1751b6cf2bad2` |
| Multicall | `0x31c9ef8a631e2489e69833df3b2cb4bf0dc413bc` |

---

## SDK y Herramientas

### Wallet Connection

> **Estado (ADR-0027, 2026-10-25):** el MVP usa **solo wallets de firma propia** — Ronin Wallet por
> EIP-6963 y WalletConnect/Reown. El acceso keyless queda pospuesto y, cuando vuelva, será con
> **Privy directo**. `tanto-widget` sale del camino crítico: no se apoya ninguna ruta de
> autenticación ni de firma en su soporte de keyless.

- **Package**: `@sky-mavis/tanto-widget` + `wagmi` + `viem@2.x` + `@tanstack/react-query`
- **Incluye**: Wagmi v2 + viem + RNS hooks preconfigurados para Ronin
- **Soporta**: Ronin Wallet (extensión/mobile), WalletConnect, EIP-6963. **Keyless: NO** — su
  soporte de Waypoint apunta a un backend retirado
- **Docs**: https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget

**Config para CryptoDuels:**

> **Corregido (2026-10-26).** El ejemplo de abajo venía con `keylessWalletConfig` y `enable: true`,
> **contradiciendo ADR-0027** y apuntando a `waypoint.roninchain.com`, apagado desde el 2026-10-16.
> Se conserva el bloque **solo** para documentar la forma del SDK; la forma correcta para el MVP es
> **sin** `keylessWalletConfig`.

```js
const config = getDefaultConfig({
  appMetadata: { appName: 'CryptoDuels', appIcon: '...', appUrl: '...' },
  // SIN keylessWalletConfig: Waypoint está retirado y su backend, apagado (ADR-0027).
  walletConnectConfig: {
    projectId: 'YOUR_WC_PROJECT_ID',  // de cloud.walletconnect.com
    enable: true,
  },
  chains: [ronin],
  initialChainId: 2020,
});
```

> **Riesgo vivo en el código, no solo en el documento.** `apps/web/src/wallet/config/wagmi.ts:210`
> sigue montando `keylessWalletConfig` con `waypointOrigin: 'https://waypoint.roninchain.com'` y
> `enable: true`, **condicionado a que exista `NEXT_PUBLIC_WAYPOINT_CLIENT_ID`**. Esa variable está
> declarada en `apps/web/.env.example:22`. Si alguien la rellena, la app ofrece un login keyless
> contra un backend apagado: el usuario vería un fallo al firmar sin explicación.
>
> No se toca el código aquí (esta tarea es solo de documentación). Queda registrado como deuda: hay
> que **retirar** la variable de `.env.example` y la rama de `wagmi.ts` antes de cualquier despliegue,
> o el fallo vuelve en cuanto alguien configure credenciales «que faltan».

**RNS hooks incluidos (no necesita librería extra):**
```js
import { useRnsName, useRnsAddress } from '@sky-mavis/tanto-widget';
const name = useRnsName({ address: '0x...' });       // → "player.ron"
const address = useRnsAddress({ name: 'player.ron' }); // → "0x..."
```

**Next.js webpack fix requerido** (WalletConnect dependencies):
```js
// next.config.ts
webpack: (config) => {
  config.resolve.fallback = { fs: false, net: false, tls: false };
  config.externals.push('pino-pretty', 'lokijs', 'encoding');
  return config;
}
```

**Cuentas externas requeridas:**
1. `cloud.walletconnect.com` → Project ID para WalletConnect
2. `developers.roninchain.com` → Client ID (solo si algún día se integra Stash/Privy, ADR-0027)

### Ronin Waypoint (Keyless) — RETIRADO

> **RETIRADO. No integrar.** Waypoint fue reemplazado por **Ronin Stash** (powered by Privy) y el
> plazo de migración **venció el 2026-10-16** (prórroga anunciada el 2026-10-02; antes 2026-09-30).
> La documentación oficial dice: *"Ronin Waypoint is now Ronin Stash, which utilizes Privy for wallet
> integration. To integrate Ronin Stash, refer to the Privy documentation."* Para Stash, Ronin ya no
> remite a `tanto-widget`.
>
> Consecuencia operativa: un jugador con dirección Waypoint que no migró conserva su USDC on-chain
> pero **no puede firmar** el `withdraw`. `apps/worker/src/auth/waypoint.ts` valida JWT contra un
> backend apagado.
>
> Decisión y alternativas: [ADR-0027](../adr/0027-player-wallet-signing-only-mvp.md).

- ~~Wallet no-custodial integrada en la app, sin extensión ni app externa~~
- ~~Login con email/social → wallet MPC generada automáticamente~~
- **Reemplazo**: Ronin Stash (Privy) — post-MVP, integración directa con el SDK de Privy
- **Trial Mode histórico**: 200 usuarios / 50 RON de cap durante el trial (ya no aplica)

### Smart Contracts

> **Corregido (2026-10-26).** Esta sección decía «Solidity 0.8.28» y «EVM version: Cancun fork»,
> contradiciendo el aviso de la cabecera de este mismo documento y el [ADR-0028](../adr/0028-solc-0.8.38-and-prague-evm.md),
> que están **Aceptados**. Un documento que se contradice a sí mismo no es una errata menor: quien
> lea solo esta sección compila con el compilador vulnerable a SOL-2026-7.
> **Verdad vigente: solc 0.8.38 + `evmVersion: "prague"`.**

- **Compilador**: Solidity **0.8.38** (ADR-0028). 0.8.19–0.8.37 están afectadas por **SOL-2026-7**,
  un bug del optimizador Yul que puede devolver valores obsoletos o eliminar escrituras necesarias.
  Este proyecto cumplía todas las condiciones para dispararlo (`optimizer.enabled` + `viaIR: true`).
- **EVM version**: **`prague`** (medido en cabeceras: `requestsHash` presente, EIP-7685). Cancun y
  Shanghai también están activos (`blobGasUsed`, `withdrawalsRoot`), y `prague` los incluye. `osaka`
  **no** se fija: no se puede demostrar desde cabeceras porque no añade campos de bloque.
- **Framework**: Hardhat ^3.17.0 (tests con `node:test` nativo, no Mocha/Chai)
- **Gestor de paquetes**: **pnpm** (12.5.1). No hay `yarn.lock` en el repositorio. Los comandos de
  abajo siguen la convención de la documentación de Ronin y deben traducirse a `pnpm`.
- **Verificación**: Ronin Sourcify — `pnpm exec hardhat --network saigon sourcify --endpoint https://sourcify.roninchain.com/server/`
  (el *trailing slash* es obligatorio)
- **Deploy plugin**: `hardhat-deploy` ^2.0.26 (**es** rocketh v2; sus paquetes `@rocketh/*` son
  internos, no una alternativa — ver `STACK.md`)
- **Deploy via consola**: Ronin Developer Console ofrece deploy in-browser con **zero gas cost** (Ronin
  sponsorea el gas) — solo para templates pre-built
- **Deploy via Hardhat**: `pnpm exec hardhat deploy --network saigon` (testnet) / `--network ronin` (mainnet)
- **Consensus**: DPoS (Consortium) — 22 validators (12 governing + 10 standard)
- **Docs**: https://docs.roninchain.com/developers
- **Developer Console**: https://developers.roninchain.com/console/

### RPC Endpoints Alternativos (para producción)

Los RPC públicos de Ronin son **rate-limited** y no deben usarse en producción.

| Provider | Mainnet | Testnet |
|----------|---------|---------|
| **Ronin (público)** | `https://api.roninchain.com/rpc` | `https://saigon-testnet.roninchain.com/rpc` |
| **Luganodes** | `https://ronin.lgns.net/rpc` | — |
| **dRPC** | `https://ronin.drpc.org` | `https://ronin-saigon.drpc.org` |

Para SLA-based RPC: ver https://docs.roninchain.com/developers/tools/node-providers

### Smart Contract Guidelines (Ronin-specific)

Reglas oficiales de Ronin para contratos de terceros. Fuente: https://docs.roninchain.com/developers/smart-contracts/guidelines

**PROHIBIDO:**
- `selfdestruct` — no usar en ningún contrato
- "Returnbomb" — no devolver cantidades arbitrarias de datos al caller
- `TransparentUpgradeableProxy` con OpenZeppelin v5.x — **ROMPE el deploy** porque auto-crea un ProxyAdmin no whitelisted
- `openzeppelin-upgrades` library para TransparentProxy — mismo problema

**USAR EN SU LUGAR:**
- **UUPS Proxy** (nuestra elección actual) o Beacon Proxy
- `hardhat-deploy` para deployments, NO `openzeppelin-upgrades`

**RECOMENDADO:**
- Seguir [Consensys Smart Contract Best Practices](https://consensys.github.io/smart-contract-best-practices/)
- No permitir arrays dinámicos sin control de tamaño (riesgo de out-of-gas)

**CREATE2 (post L2 hardfork 2026-05-12):**
- Factory standard `0x4e59b44847b379578588920cA78FbF26c0B4956C` **ya disponible** — blacklist levantado en el hardfork.
- Factory alternativa `0x47211409ff98f42834203db289387c71e2275eae` sigue funcionando (compat con código pre-hardfork).
- Pre-hardfork la restricción existía; cualquier doc/skill que aún la mencione como activa está desactualizado.

**Testnet Faucet:**
- https://faucet.roninchain.com — RON y ERC-20 tokens
- Límite: 5 requests por día
- Formato: dirección `0x123abc...`

### The Graph (Subgraph)
- Ronin soporta The Graph para subgraphs
- Alternativa a Satsuma para indexing
- Deploy en The Graph Studio
- Docs: https://docs.roninchain.com/developers/tools/the-graph

### Gas Sponsoring (campaña opcional, no arquitectura)

ADR-0022 fija el modelo: **el jugador paga su gas y la aleatoriedad**. El
patrocinio no forma parte del camino de pago.

- **Es configuración, NO código** — no requiere cambios en el SDK.
- Contactar a un representante de Ronin con: dirección del contrato, funciones a
  sponsorear y fechas.
- Únicas funciones candidatas: `deposit()` y `withdraw()`. **Nunca** la creación
  de duelos ni el fee de VRF.
- Dos tiers: 1) Local (studio + Ronin co-fund), 2) Global Ronin (usuarios nuevos
  con wallet keyless).
- Fallback si la payer wallet < **0,25 RON** → paga el usuario. (El fee de VRF medido es 0,2043 RON más el gas de la transacción; el umbral antiguo de 0,02 RON cubría el 9 % del fee real.)
- Se evalúa como palanca de conversión y se retira sin tocar contratos.
- **Grant**: hasta $20k — https://www.roninchain.com/waypoint-developers
- **Request form**: https://forms.gle/a55W99BuUK6Wg37KA
- **Docs**: https://docs.skymavis.com/mavis/ronin-waypoint/guides/sponsor-gas

### Account abstraction (ADR-0022)

- **Objetivo**: jugar sin firmar cada duelo, con el gas pagado por la cuenta del
  jugador. Sin paymaster propio y sin flotante de la plataforma.
- **ERC-4337 verificado el 2026-10-18**: EntryPoint **v0.6, v0.7 y v0.8** están
  desplegados en mainnet (2020) y Saigon (202601) en sus direcciones canónicas.
  El endpoint público de Pimlico para la chain 2020 responde
  `eth_supportedEntryPoints` con las tres versiones.
- **EIP-7702: no usar todavía.** Ronin implementó `SetCodeTx` en su fork, pero
  rechaza la codificación final de la especificación: una tx tipo `0x04`
  construida con viem devuelve `rlp: too few elements for types.SetCodeTx` en
  mainnet y en Saigon. Se adopta 4337 con smart account (dirección propia). El
  fork también incluye un tipo `SponsoredTx` nativo, que no se adopta porque el
  modelo es que paga el jugador.
- **Bundler**: Pimlico público para pruebas; en producción, API key con SLA o
  instancia auto-hospedada (Alto/Rundler) para no depender de un solo proveedor.
  EntryPoint objetivo: **v0.8**.
- **Session keys**: permisos acotados por duelo, tope diario, tiers permitidos,
  caducidad y revocación visible en la UI. La clave va en passkey/WebAuthn
  cuando el proveedor lo permita: una clave en `localStorage` es XSS-robable.

### Fiat On-Ramp
- **Package**: `@sky-mavis/waypoint` (sub-import `@sky-mavis/waypoint/deposit`)
  - **Aviso (ADR-0027, 2026-10-25):** este sub-import pertenece al SDK de Waypoint, retirado el
    2026-10-16. **No planificar el on-ramp sobre este paquete.** Si el on-ramp entra en el producto,
    la vía es el SDK de Privy o el proveedor de on-ramp directamente
- **Vendors**: Transak, Moonpay, Ramp, Onmeta, Onramper
- **Tokens en Ronin**: RON, AXS, SLP, USDC, WETH, PIXEL, BANANA, APRS
- **80+ monedas fiat**: USD, EUR, GBP, JPY, KRW, y más

```js
import { Deposit } from "@sky-mavis/waypoint/deposit";
const deposit = new Deposit({
  clientId: "YOUR_CLIENT_ID",
  redirectUri: "https://cryptoduels.com/deposit-callback",
  theme: "dark",
});
const result = await deposit.start({
  walletAddress: userAddress,
  fiatCurrency: "USD",
  fiatAmount: 50,
  cryptoCurrency: { network: "ronin", symbol: "USDC" },
});
// result: { provider, transactionHash, fiatCurrency, cryptoCurrency, fiatAmount, cryptoAmount }
```

- **Gotcha Ramp**: Al usar Ramp con address manual, debe tener prefijo `ronin:` → `ronin:1234567890abcdef...`
- **Debug**: `deposit.dryRun({ ... })` retorna URL sin abrir popup

### Katana Swap SDK
- SDK para habilitar swaps de tokens dentro de la app
- **GitHub**: https://github.com/skymavis/katana-sdk
- **Relevancia para CryptoDuels**: Post-MVP, relevante para el FeeProcessor (auto-swap USDC→RON)

### Grant Programs
| Programa | Descripción | URL |
|----------|-------------|-----|
| **Ecosystem Grant** | Fondos y recursos para proyectos en Ronin | https://www.roninchain.com/grants-program |
| **Gas Sponsor Grant** | Hasta $20k en gas para Keyless Wallet | https://www.roninchain.com/waypoint-developers |
| **Revenue Share** | Revenue sharing por usuarios onboarded | https://blog.roninchain.com/p/builder-revenue-share-program |
| **Marketing Support** | Amplificación de marketing por Ronin team | https://support.roninchain.com/hc/en-us |
| **Builder Discord** | Canal de builders en Discord de Ronin | https://discord.com/invite/roninnetwork |

### Recursos
- **Docs Ronin**: https://docs.roninchain.com/
- **Docs Sky Mavis**: https://docs.skymavis.com/
- **Developer Console**: https://developers.roninchain.com/console/
- **Faucet Testnet**: https://faucet.roninchain.com/ (Saigon)
- **Bridge**: https://bridge.roninchain.com/
- **Support**: developersupport@skymavis.com

## Nota: RPC WebSocket

Ambos endpoints WS (mainnet y testnet) requieren autenticación con API key de Sky Mavis (`X-API-Key` header).
- **Mainnet**: `wss://api-gateway.skymavis.com/rpc/socket`
- **Testnet**: `wss://api-gateway.skymavis.com/rpc/testnet-socket`
- **Rate limit WS**: 10 req/s, 100 subscriptions/día
- **Subscriptions soportadas**: `newHeads`, `newPendingTransactions`, `logs` (via `eth_subscribe`)

**IMPORTANTE**: Los rate limits de WebSocket son MUY bajos (100/día). Para el backend worker con listener de eventos `DuelResolved`, considerar usar polling HTTP como backup, o un node provider dedicado (Alchemy/Chainstack) para WebSocket sin límites restrictivos.

## Migración L2: COMPLETADA (2026-05-12, block 55,577,490)

Ronin migró a OP Stack L2 con éxito. Estado confirmado:
- **Chain ID mainnet**: se mantiene en `2020` (sin cambio)
- **Addresses verificadas sin cambio**: VRF Coordinator `0x16a62a921e7fec5bf867ff5c805b662db757b778`, USDC `0x0b7007c13325c48911f73a2dad5fa5dcbf808adc`
- **Gas model cambió**:
  - `priority_fee` mínimo 20 gwei (es el componente que sustituye al antiguo "floor 20 gwei sobre base_fee")
  - `base_fee` dinámico desde 1 gwei
  - Componente L1 data fee añadido por tx (típicamente bajo en stable blob market)
  - Costes de la era pre-hardfork ($0.10/duelo) citados en documentos antiguos **no son válidos**: medido el 2026-10-20, 0,2190 RON ≈ $0,0127 por duelo de azar
- **Block time**: ~2s (era ~3s; ~1.5× más rápido — el target 100-200ms era marketing de la propuesta OP Stack) → `query.refetchInterval >= 2000ms` recomendado en frontend para no saturar al RPC
- **`eth_getLogs` split point**: bloques `< 55,577,490` (mainnet) o `< 45,528,550` (Saigon) son pre-hardfork. Queries no pueden abarcar pre/post — usar 2 batches si se necesita historial completo
- **EVM version**: target `prague` desde 2026-10-25 (medido en cabeceras: `requestsHash` presente). `osaka` no está demostrado y no se fija. Solc **0.8.38** (corrige SOL-2026-7; 0.8.19–0.8.37 afectadas)
- **CREATE2 standard factory `0x4e59b...`** ya disponible (blacklist levantado)
- **Skynet RPC** SUNSET confirmado — migrar a third-party (Alchemy/Chainstack/dRPC) o RPC público de Ronin
- **OP Stack predeploys disponibles**: `GasPriceOracle`, `L1Block`
- **Acción CryptoDuels**: re-calibrar VRF gas params, registrar dApp para Proof of Distribution builder rewards (10% revenue share — ver sección Grant Programs).

---

## Ronin Gold Standard Checklist

Checklist oficial de Ronin para dApps que quieran visibilidad, grants y showcases. Fuente: https://docs.roninchain.com/developers/gold-standard

### Primer paso obligatorio
- [ ] Registrar CryptoDuels en el **dApp Directory**: https://github.com/ronin-chain/dapp-directory

### Security (Smart Contracts)
- [x] Usar OpenZeppelin (battle-tested libraries)
- [x] Usar `reentrancyGuard`
- [x] Restringir funciones privilegiadas con `onlyOwner` / RBAC
- [x] Asegurar upgradeability (UUPS proxy)
- [ ] Unit tests + property-based tests + **auditoría de terceros**
- [x] Multi-sig (Gnosis Safe) para funciones admin
- [ ] Timelock en funciones admin (post-MVP)
- [ ] Deployer address separada para mainnet
- [ ] Verificar contratos en testnet y mainnet (Sourcify)

### Security (dApp)
- [ ] Sanitizar inputs, escapar outputs (XSS)
- [ ] Content Security Policies (CSP) en Next.js
- [ ] Validar datos blockchain on-chain — no confiar en datos del usuario
- [ ] Usar **EIP-712** para mensajes firmados (en vez de firma plain)
- [ ] Auditar y actualizar dependencias de terceros

### User Experience
- [x] Soportar Ronin Wallet para interacciones blockchain
- [ ] ~~Integrar Ronin Waypoint (keyless wallet)~~ — **ANULADO**: Waypoint retirado 2026-10-16. Keyless
  vuelve post-MVP con Privy directo (ADR-0027)
- [ ] Permitir explorar la app sin conectar wallet primero
- [ ] Soporte de **Ronin Name Service (RNS)** para mostrar nombres en vez de addresses
- [ ] Optimizar para desktop Y mobile
- [ ] Mensajes de error claros + opciones de recuperación
- [ ] Política de privacidad

### Scalability
- [x] Arquitectura modular de contratos (Vault + Resolver separados)
- [ ] Offload computación pesada a service providers
- [ ] CDN para assets (Vercel lo cubre automáticamente)
- [ ] Load testing para tráfico alto

### Social & Community
- [ ] Presencia activa en Twitter/X
- [ ] Servidor Discord
- [ ] Unirse al Discord de Ronin Builders: https://discord.com/invite/uPBzMqYJWe
- [ ] Updates regulares a la comunidad

### Nice to Have
- [ ] Soporte de `delegate.xyz` registry
- [ ] SAFE Core SDK para conexión con Ronin Multisig
- [ ] Soporte completo de Saigon Testnet
- [ ] Multi-idioma

---

## Referral Program de Ronin

- **Comisión**: 10% de los ingresos generados por usuarios referidos en todo el ecosistema Ronin
- **Requisito**: Integrar Ronin Wallet y onboardear nuevos usuarios
- **Detalles**: https://blog.roninchain.com/p/builder-revenue-share-program
- **Relevancia**: Si CryptoDuels onboardea jugadores a Ronin, ganamos 10% de su actividad fuera de nuestra plataforma también

---

## Gas Model (post L2 hardfork)

**Hardfork OP Stack L2 completado el 2026-05-12, bloque 55,577,490.** Reemplaza el modelo EIP-1559 pre-hardfork (activado 17-mar-2026 bloque 43447600 con floor 20 gwei sobre base_fee).

| Parámetro | Pre-hardfork | Post-hardfork (vigente) |
|-----------|--------------|-------------------------|
| `priority_fee` floor | — (incluido en floor combinado) | 20 gwei (mínimo) |
| `base_fee` | Dinámica, empieza 1 gwei, sube con congestión | Dinámica, empieza 1 gwei, micro-gwei típico |
| Gas mínimo efectivo | 20 gwei + base_fee | `priority_fee` + `base_fee` + L1 data fee |
| L1 data fee | N/A | Añadido por tx (modelo OP Stack) |

**ACCIÓN REQUERIDA**: Cualquier código que hardcodee 20 gwei como `gasPrice` legacy está roto. Usar `priority_fee` y `base_fee` separados via:
```js
// viem
const fees = await publicClient.estimateFeesPerGas();
// → { maxFeePerGas, maxPriorityFeePerGas }
```

**Detección vía RPC** (sin cambio):
```
eth_feeHistory → baseFeePerGas = micro-gwei típico post-hardfork
```

**Impacto en VRF**: la fórmula antigua `basefee * 2 + 20 GWEI` quedó **inválida** (asumía floor 20 gwei sobre base_fee, eliminado). Modelo **implementado hoy**: `gasPriceToFulfill = block.basefee + vault.vrfGasPriceOffset()` — offset por defecto 30 gwei, ajustable por admin (`setVrfGasPriceOffset`, `CryptoDuelsVault.sol`; reader en `apps/worker/src/duels/vrf-fee-estimator.ts`). La recalibración sigue siendo operación: medir con `eth_feeHistory` en la ventana de launch y ajustar el offset, no el código.

---

## RON Staking & Delegation (referencia para FeeProcessor post-MVP)

### Mecánica de Staking
- **No hay mínimo de stake** para delegadores
- **Lock de 3 días** tras cada nuevo depósito antes de poder retirar/mover
- Rewards basados en el **balance más bajo del día** (no promedio)
- Día 1 tras stake = 0 rewards (empiezan al día siguiente a las 00:00 UTC)
- Claim de rewards: **1 vez por día** (00:00 UTC reset)
- **NO auto-compound** — hay que clamar y re-delegar manualmente

### APR Estimado (año 1, asumiendo 50% supply staked)
| Comisión validador | APR delegador |
|:------------------:|:-------------:|
| 5% | ~19.19% |
| 10% | ~18.18% |
| 20% | ~16.16% |

### Pool de Rewards
- 180M RON total over 8 años (30M/año los primeros 3 años, luego decrece)
- Long-term: transaction fees reemplazarán staking rewards

### Protección del Delegador
- El principal **NUNCA se slashea** — solo el self-stake del validador
- Durante downtime del validador, delegadores ganan 0 rewards (pero no pierden principal)
- **Governing Validators** (12) son siempre seleccionados → opción más segura

### Contratos de Staking
| Contrato | Address | Red |
|----------|---------|-----|
| StakingProxy | `0x9C245671791834daf3885533D24dce516B763B28` | Saigon testnet |
| StakingProxy | No publicada en docs — buscar en `genesis/mainnet.json` | Mainnet |
| RoninValidatorSet | `0x0000000000000000000000000000000000000011` | Mainnet |

### Implicaciones para FeeProcessor
- Delegar programáticamente = llamar `StakingProxy.delegate(validator, amount)`
- Re-staking requiere tx separada: claim + delegate (keeper/cron)
- Elegir un **Governing Validator** para rewards consistentes
- Lock de 3 días implica que el FeeProcessor no puede ser líquido

---

## Node Providers (para producción)

| Provider | WebSocket | Testnet | Notas |
|----------|:---------:|:-------:|-------|
| **Alchemy** | Sí | Sí | Subgraphs incluidos |
| **Chainstack** | Sí | Sí | Archive desde tier básico |
| **dRPC** | Sí | Sí | Distribuido global |
| **Moralis** | No | Sí | Extended RPC, APIs de datos |
| **Tatum** | Sí (Business) | Sí | 200+ RPS, incentivos para builders Ronin |
| **Tenderly** | Sí | Sí | Debugging, EVM dev environments |

**Recomendación CryptoDuels**: Alchemy o Chainstack para producción (WebSocket + archive). Tenderly para debugging en desarrollo.

## API Providers (indexing off-chain)

| Provider | Testnet | APIs |
|----------|:-------:|------|
| **GoldRush (Covalent)** | No | Wallet, NFT, Token, Price, Blockchain |
| **Moralis** | Sí | Wallet, NFT, Token, Price, Blockchain |

---

## Servicios Adicionales del Ecosistema

### Ronin Name Service (RNS)
- Portal: https://id.roninchain.com/
- SDK: https://docs.skymavis.com/ronin/rns
- Dominios `.ron` → resolver a addresses `0x...`
- Integrado en bridge, wallets y dApps del ecosistema
- **CryptoDuels**: mostrar `.ron` en vez de addresses truncadas en el lobby

### delegate.xyz (Wallet Delegation)
- Registro: `0x00000000000000447e69651d841bd8d104bed493` (mainnet + testnet, misma address)
- SDK: `npm install @delegatexyz/sdk viem`
- API REST: `https://api.delegate.xyz/registry/v2/` (25 req/10s, ampliable con API key)
- **CryptoDuels**: permite jugar con hot wallet mientras fondos están en cold vault

### Revoke Tool
- URL: https://ronin.axiedao.org/revoke/ (por AxieDAO)
- Revocar approvals ERC-20/NFT otorgados a contratos
- Los approvals de CryptoDuels aparecerán aquí

### Ronin Safe (Multisig)
- URL canónica: `https://ronin.safe.onchainden.com/` (Den canonical post-May 2026)
- Legacy: `https://multisig.roninchain.com/` → 301 redirect a la URL canónica
- Transaction Service URL sin cambio: `https://transaction.multisig.roninchain.com/`
- Compatible con Safe {Core} SDK estándar
- **protocol-kit v7 GOTCHA**: `DEFAULT_SAFE_VERSION` cambió a `1.4.1` pero v1.4.1 NO está deployed en Ronin chainId 2020. Especificar `safeVersion: '1.3.0'` explícitamente al crear Safes con el SDK, o el address prediction fallará.

### Ronin Analytics
- URL: https://ronin-stats.roninchain.com/
- Stats a nivel de chain

---

## Verificación de Contratos (Sourcify)

- **Server**: `https://sourcify.roninchain.com/server/` (NO olvidar trailing slash)
- **UI**: `https://sourcify.roninchain.com/`
- **No requiere API key**

### Métodos de verificación
```bash
# Hardhat (hardhat-deploy)
hardhat sourcify --endpoint https://sourcify.roninchain.com/server/ --network ronin

# Foundry (forge)
forge verify-contract --verifier sourcify \
  --verifier-url https://sourcify.roninchain.com/server/ \
  --chain-id 2020 <ADDRESS> src/Contract.sol:Contract
```

---

## The Graph en Ronin

```bash
# Setup
npm install -g @graphprotocol/graph-cli
graph init --studio cryptoduels-ronin

# Build & deploy
graph codegen && graph build
graph auth --studio <DEPLOY_KEY>
graph deploy --studio cryptoduels-ronin
```

- Registry on-chain está en **Arbitrum One** (requiere ETH en Arbitrum para publish)
- El CLI auto-fetch ABI si el contrato está verificado en Sourcify
- Query URL: `https://gateway-arbitrum.network.thegraph.com/api/[api-key]/subgraphs/id/<ID>`
- Naming: Title Case ("CryptoDuels Ronin")

---

## USDC Bridge Limits

| Tier | Rango | Velocidad |
|------|-------|-----------|
| Tier 1 (fast) | < 1M USDC | Automático |
| Tier 2 | ≥ 1M USDC | Automático, más lento |
| Tier 3 | ≥ 2M USDC | Review manual, ~0.001% fee |
| **Daily cap** | **2.5M USDC** | Tier 3 no cuenta contra el cap |

---

## Cómo Adquirir RON (para usuarios)

| Método | Plataformas |
|--------|-------------|
| **CEX** | Binance, Coinbase, OKX, Crypto.com, Gate.io, Bitget, MEXC, Coins.ph |
| **Fiat on-ramp** | Ramp, OnMeta — via https://purchase.roninchain.com |
| **DEX** | Katana (https://app.roninchain.com/swap) |
| **Bridge** | Gas.zip, Layerswap, Relay, SideShift, StealthEX |

---

## RON Tokenomics

| Dato | Valor |
|------|-------|
| Hard cap | 1,000,000,000 RON |
| Unlock | 108 meses (continuo) desde enero 2022 |
| ~Desbloqueado (marzo 2026) | ~75% |
| Community Incentives | 30% |
| Sky Mavis | 30% |
| Rewards (staking) | 25% |
| Ecosystem Fund | 15% |
| Supply API | `https://supply-api.roninchain.com/info/ron?q=circulatingSupply` |

---

## Auditorías de Seguridad de Ronin

| Componente | Auditor | Fecha |
|------------|---------|-------|
| Bridge | Verichains | Jun 2022 |
| Bridge | Beosin | Sep 2023 |
| Bridge | Beosin + Verichains | Ago 2024 |
| DPoS Consensus | Certik | Mar 2023 |

**CryptoDuels necesitará su propia auditoría** — Ronin no audita contratos de terceros.

---

## Trusted Domain System (TDS)

Para que CryptoDuels aparezca como "Mavis' Friends" (verificado) en Ronin Wallet en vez de "Unknown":
- Submeter PR al repo **Ronin Ecosystem Projects** en GitHub
- Sin esto, los usuarios verán un warning amarillo "Unverified" al interactuar con la dApp
- Niveles: Mavis' dApp > Mavis' Friends > Unverified (warning) > Banned

## Waypoint Token Validation (Backend) — HISTÓRICO

> **RETIRADO (ADR-0027).** Esta sección describe cómo se validaba un JWT de Waypoint. El backend de
> Waypoint está apagado desde el 2026-10-16. Se conserva solo como referencia para interpretar código
> antiguo; `apps/worker/src/auth/waypoint.ts` debe retirarse. El nuevo modelo de Privy **no expone un
> endpoint OIDC/JWKS público**: actúa como auth provider OAuth-compliant con access tokens
> ES256/SPKI.

Para verificar tokens JWT de Waypoint en el backend (histórico):
- **JWKS endpoint**: `https://waypoint.roninchain.com/.well-known/jwks.json`
- **OIDC issuer**: `https://id.skymavis.com`
- **Key type**: EC P-256
- **Rotación de keys**: cada 6 semanas (key anterior válida 7 días más)
- **Validar audience** contra Client ID de Developer Console
- Librerías recomendadas: `jwks-rsa` + `jsonwebtoken` (JS), `PyJWT` (Python), `go-oidc/v3` (Go)

## Gas Suggestion API (post-hardfork)

Fórmula oficial de Ronin para sugerir gas prices, vigente post L2 OP Stack:
```
base_fee = max(1 GWEI, avg_20_block_base_fee) × 2
priority_fee = max(20 GWEI, avg_20_miner_tip)
high_tier = medium × 1.2
```
Usa `eth_feeHistory` con últimos 20 bloques al percentil 60.

**Nota L2**: añade L1 data fee a la estimación final si se quiere total honesto (usa `GasPriceOracle` predeploy o herramientas del provider).

## SIWE con Ronin Wallet

Implementación de Sign-In With Ethereum (EIP-4361) para Ronin:
- **Implementación actual**: `viem/siwe` (`parseSiweMessage` + `verifySiweMessage`, EOA + EIP-1271) en `apps/worker/src/auth/siwe.ts`. El JWT de Waypoint con `jose` es **legacy retirado** (ADR-0027); `jose` sigue en uso para JWT de sesión. NO se usan los paquetes `siwe`/`ethers`.
- Construir `SiweMessage` con domain, address, chainId (2020), nonce, statement
- Firmar via `provider.request({ method: "personal_sign" })`
- **Gold Standard recomienda EIP-712** en vez de personal_sign para mejor UX
- Docs: https://docs.skymavis.com/ronin/wallet/guides/sign-in

## Skynet (DEPRECATED)

**NO USAR** — Skynet Web3 API fue sunset Q1 2025. Migrar a:
- Moralis, Alchemy, GoldRush (Covalent) para queries on-chain
- The Graph para indexing personalizado

## Whitepaper

PDF: https://drive.google.com/uc?export=download&id=1pZoUWvbT45-G7zcD2XThPFFPDrUGeqYc

---

## Erratas corregidas (2026-10-26)

Cuatro contradicciones que este documento tenía **consigo mismo** o con una decisión ya aceptada.
Se listan porque el patrón importa: no eran datos desactualizados por el paso del tiempo, eran datos
que se contradecían **en el mismo archivo**, y sobrevivieron a varias revisiones.

| Sección | Decía | Verdad | Por qué importa |
|---|---|---|---|
| Smart Contracts | «Solidity 0.8.28» | **0.8.38** (ADR-0028) | 0.8.19–0.8.37 tienen SOL-2026-7. Compilar con 0.8.28 en el contrato que custodia el USDC es la peor errata posible |
| Smart Contracts | «EVM version: Cancun fork» | **`prague`** | La cabecera del mismo documento ya decía `prague`. Cancun es un subconjunto |
| Smart Contracts | `yarn hardhat …` (3 veces) | **pnpm** | No existe `yarn.lock`. Un comando que no funciona en el repo no es documentación, es una trampa |
| Wallet Connection | `keylessWalletConfig … enable: true` | **sin keyless** (ADR-0027) | Activaba un login contra `waypoint.roninchain.com`, apagado desde 2026-10-16 |

**La primera y la segunda se contradecían con la línea 346 del propio archivo**, que ya decía
`prague` + `0.8.38`. Es decir: el documento era correcto en un sitio y falso en otro, y nada avisaba.

### Deuda de código asociada (no corregida aquí)

`apps/web/src/wallet/config/wagmi.ts:210` monta la rama keyless con `enable: true`, condicionada a
`NEXT_PUBLIC_WAYPOINT_CLIENT_ID` — variable declarada en `apps/web/.env.example:22`. Mientras ambas
existan, rellenar una credencial «que falta» reactiva un camino muerto.

Corregir esto es un cambio de código, y esta tarea es solo de documentación. Queda registrado para
que no se descubra por un usuario que no puede firmar.
