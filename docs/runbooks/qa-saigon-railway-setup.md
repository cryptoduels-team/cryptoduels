# Runbook — QA en producción con Saigon testnet (worker + bot)

> **Clase: R (recetario)**
>
> **Qué es esto**: CryptoDuels se testea *en producción* (Vercel + Railway deployados), pero toda la cadena apunta a la **testnet Saigon (chainId 202601)**. Este runbook documenta la configuración exacta para que el worker WebSocket conecte, autentique con SIWE, opere matchmaking y empareje contra el **bot** de testnet. Al pasar a mainnet, solo cambian las direcciones y `BOT_ENABLED=false` (el bot es testnet-only por política de seguridad).
>
> **Fetch de la configuración actual**: los valores de abajo están confirmados contra el código del repo (env-validator del worker, scripts Saigon) — no son suposiciones.

---

## 1. Arquitectura desplegada

| Capa | Host | Servicio |
|------|------|----------|
| Frontend (Next.js) | **Vercel** | `cryptoduels.vercel.app` |
| Worker (WebSocket + matchmaking + bot) | **Railway** | `wss://worker-production-93ca.up.railway.app` |
| Redis (estado matchmaking + nonces SIWE) | **Railway** | servicio Redis privado (`redis.railway.internal`) |
| Contratos (Vault/VRF/USDC) | Ronin **Saigon** (202601) | addresses abajo |

El worker ya responde `healthz/readyz` (`https://worker-production-93ca.up.railway.app/healthz` → `{"status":"ok","state":"ready"}`). **Sin `REDIS_URL` el worker arranca fatal (NonceManager fail-closed) — Redis es obligatorio también para QA multi-jugador + bot.**

---

## 2. Requisitos previos

- Cuenta Railway con el proyecto `cryptoduels` y el servicio worker ya desplegado.
- CLI Railway autenticado: `railway login`.
- CLI Vercel autenticado (para web): `vercel login`.
- Wallet **deployer** con RON + USDC en Saigon (para financiar al bot).
- Scripts listos: `contracts/scripts/setup-bot-wallet.ts`.
- **Redis local en `127.0.0.1:6379`** para el harness e2e de Saigon (ver abajo) —
  no es el Redis de Railway.

### Redis local para el harness `test:e2e:integration:saigon`

`scripts/e2e-integration/lib/saigon-env.ts` escribe `REDIS_URL=redis://127.0.0.1:6379`
en el `.env` del worker que lanza. Es obligatorio: el `NonceManager` es **fail-closed**
(`apps/worker/src/auth/nonce.ts`) — sin Redis el worker arranca fatal, `/healthz`
nunca responde y el pre-flight del harness muere por timeout antes del primer spec.

```powershell
pnpm wire:redis start     # Memurai local, espera a que responda
pnpm wire:redis status    # ping + versión
Test-NetConnection 127.0.0.1 -Port 6379   # probe TCP si sospechas que no escucha
```

> Requiere Memurai instalado localmente (`scripts/dev/redis-local.mjs` falla con
> exit 2 si no está). Alternativa CI: un contenedor `redis:8-alpine` en 6379.

---

## 3. Crear / verificar el servicio Redis en Railway

1. Dashboard Railway → proyecto `cryptoduels` → **New Service → Redis** (template oficial; el worker no requiere Redis 8, v7 es suficiente).
2. Copia la URL **privada** del Redis (Network → Private Networking):
   ```
   redis://default:<password>@<redis-service>.railway.internal:6379
   ```
3. En el servicio **worker** → Variables → añade:
   ```
   REDIS_URL=${{Redis.REDIS_URL}}
   ```
   (o la URL privada escrita; Railway llena la referencia automáticamente al añadir Redis).
   > Sin `REDIS_URL` el worker arranca **fatal** (NonceManager fail-closed — ver §2): auth SIWE, matchmaking y nonces requieren Redis obligatoriamente.

---

## 4. Variables del servicio worker (Railway)

### Obligatorias (validación del worker - `env-validator.ts`)

| Variable | Valor Saigon (testnet) | Notas |
|----------|------------------------|-------|
| `CHAIN_ID` | `202601` | (default ya 202601) |
| `RONIN_RPC_URL` | *(ver "Provider RPC Saigon" abajo)* | **No usar el RPC público** `saigon-testnet.roninchain.com/rpc` — verificado 2026-08-22: devuelve HTTP 500 en `eth_blockNumber` y `eth_getLogs` (endpoint degradado). Usar un provider dedicado (dRPC/Ankr/Chainstack) para Saigon |
| `RONIN_WS_URL` | `wss://saigon-testnet.roninchain.com/ws` | opcional; si vacío, fallback HTTP poll |
| `RONIN_WS_API_KEY` | *(si tu RPC WS requiere key)* | opcional |
| `OPERATOR_PRIVATE_KEY` | clave privada (0x + 64 hex) del **operator** | requerido, validado por regex; debe ser un EOA del Vault |
| `VAULT_ADDRESS` | `0x7779d43095d3eee830b77aee9914e340d4253f20` | **corregido 2026-10-27:** el default viejo (`0xf46e56fd…`) no está en el registro de despliegue. Fuente de verdad: `contracts/deployments/saigon/CryptoDuelsVault_Proxy.json` + `packages/shared/src/constants/addresses.ts:44`. Volver a medir: `node -e "console.log(require('./contracts/deployments/saigon/CryptoDuelsVault_Proxy.json').address)"` |
| `USDC_ADDRESS` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` | Saigon USDC |
| `VRF_ADDRESS` | *(ver nota abajo)* | Debe ser el coordinator que usa el Vault en Saigon |
| `PORT` | `8080` | Railway lo inyecta; el worker usa `process.env.PORT` |

### Provider RPC Saigon (CRÍTICO)

El RPC público `https://saigon-testnet.roninchain.com/rpc` está **degradado** (verificado 2026-08-22: HTTP 500 en `eth_blockNumber` y `eth_getLogs`). El worker necesita un RPC fiable para:
- **Event listener** (`eth_getLogs` en el Vault) — procesar resultados on-chain.
- **Envío de txs del operador** — crear duelos por el bot.

**Solución implementada (2026-08-22)**: migrado a **dRPC dedicado** (gratis, sin tarjeta):
```
RONIN_RPC_URL=https://lb.drpc.live/ronin-saigon/<TU_KEY>
```
**IMPORTANTE**: además hay que setear el **rango de bloques** del `eth_getLogs` del worker, porque el default del código es 500 (`CHUNK_POST_L2` en `listener.ts:41`) y los providers limítal a 200. Sin esto, CUALQUIER provider devolverá `Invalid params` (rango 500 > límite 200):
```
RONIN_MAX_BLOCK_RANGE_POST_L2=200
```
Sin esas dos variables, el event listener no puede leer los eventos del Vault y el flujo on-chain se bloquea.

Para crear la key dRPC: https://drpc.org → My Account → Sign up → Endpoints → Create Endpoint → **Ronin → Saigon Testnet** → copiar URL completa (trátala como secreto; contiene tu key).

---

### Nota sobre `VRF_ADDRESS` y `TESTNET_VRF_ADDRESS`

En Saigon QA se usa el **TestnetVRFCoordinator** (contrato de test que cumple el flujo VRF sin esperar oráculo). El flujo exacto está en `contracts/scripts/deploy-testnet-vrf.ts`:

```
1. Deploy TestnetVRFCoordinator → vrfAddress
2. Upgrade CryptoDuelsVault con ese coordinator
3. Update Railway env: VRF_ADDRESS=${vrfAddress}
4. Update Railway env: TESTNET_VRF_ADDRESS=${vrfAddress}
```

Por tanto, en Saigon debes:
- `VRF_ADDRESS` = la dirección del TestnetVRFCoordinator que **actualmente** usa el Vault (verifícalo on-chain: `vault.vrfCoordinator()`; los scripts de diagnóstico `vrf-fee-estimate.ts` / `vrf-coordinator-activity.ts` usan la dirección corriente — NO asumas la del AGENTS).
- `TESTNET_VRF_ADDRESS` = la misma dirección (el worker llama `fulfillPending()` en `creator.ts` solo cuando está fijada).

> **Driver de la decisión**: no pongas aquí la dirección mainnet de VRF; si el Vault está con TestnetVRFCoordinator, ambas variables apuntan a él.

### Bot (testnet; gate a Saigon via `bot-network-gate.ts`)

| Variable | Valor | Notas |
|----------|-------|-------|
| `BOT_ENABLED` | `true` | Se ignora en mainnet por el gate anti-mainnet |
| `BOT_PRIVATE_KEY` | 0x + 64 hex | **Se deriva `BOT_ADDRESS` de ella al arrancar si no se setea** (`botAddress` derived). Genérala con `setup-bot-wallet.ts` (abajo) |
| `BOT_CONSENT_ENABLED` | `true` | Constitución Property #8: el worker OFRECE (`queue:bot_offered`) tras el `queue:timeout` y el jugador ACEPTA (`queue:bot_accepted`) o declina (`queue:leave`/silencio 30s). **El bot solo se inyecta con consentimiento** (restaurado 2026-11-22; el auto-inject de #1066 fue retirado). Nota 2026-11-22: la variable no se lee hoy — el consent es el ÚNICO camino (no hay flag de apagado); la conservamos para el flip documentado en `bot-consent-flip.md` |

### Liveness del bot (T1, 2026-11-22)

El bot ya NO se auto-inyecta a los 5 s (`scheduleBotMatch` es un no-op registrado,
`bot:schedule_retired`). Es el **plan C** del estudio lichess (`odd/rea-intelligence/
matchmaking/lichess-pool-study.md` §5.4): se ofrece solo cuando el `queue:timeout`
del jugador humano dispara (`MAX_QUEUE_WAIT_MS`, default 60 s). Sin oferta aceptada,
nunca hay emparejamiento contra bot — la ventana ELO dinámica ya no puede ser
interceptada por el bot (defecto de los duelos 28-31 en Saigon).

### Ventana dinámica (MM_WIDEN_*)

| Variable | Valor | Notas |
|----------|-------|-------|
| `MM_WIDEN_RATE` | `2` (default) | puntos ELO por segundo de espera del ancla |
| `MM_WIDEN_CAP` | `300` (default) | techo del ensanche; anclas <1000 ELO top 100; ≥2 timeouts/24h top 150. **Kill switch: `0` = FIFO puro** |

**Incidente 2026-11-22 (duelos 28-31)**: el bot (1500) interceptaba a dos humanos
con brecha 32 porque su timer de 5 s + reintentos corría DENTRO de la carrera de la
ventana (widen 16 < 32). Mitigación inmediata: `MM_WIDEN_CAP=0`. Raíz arreglada el
mismo día (bot gated a liveness + consent #8) y **CAP restaurado a 300** — la A/B
de la ventana vuelve a medir el comportamiento diseñado. Si volviera el defecto:
`railway variables --set MM_WIDEN_CAP=0 --service worker` (kill switch inmediato,
sin deploy) y reportar en `odd/tasks/bot-fallback-liveness.md`.

### Importante
- **`BOT_ENABLED=true` en mainnet es bloqueado por el gate** (`resolveBotEnabled` solo permite `chainId === 202601`): si algo está corregido, ver boot logs `bot:disabled_by_network_gate`.

### Opcionales / hardening

| Variable | Valor | Notas |
|----------|-------|-------|
| `ALLOWED_ORIGINS` | default ya incluye `https://cryptoduels.gg,https://www.cryptoduels.gg,https://preview.cryptoduels.gg,https://*.vercel.app,http://localhost:3000` | responde «desde dónde puede llegar la conexión»; verifica no romper el origin WS |
| `SIWE_DOMAINS` | default `cryptoduels.gg,www.cryptoduels.gg,preview.cryptoduels.gg` | **exacto, sin comodines**: responde «a qué dominio está ligada la identidad». Un entorno local tiene que declarar su host (`localhost:3000`) o no podrá iniciar sesión. El dominio de preview es un host propio: ver [vercel-preview-domain.md](vercel-preview-domain.md) |
| `DRAINING_SECONDS` | `30` | graceful shutdown WS |
| `TRUST_PROXY` + `TRUSTED_PROXY_CIDRS` | `true` + tu rango | Railway está detrás de proxy; para IP cap correcta |
| `MAX_CONNECTIONS_PER_IP` | `3` | default |
| `ERROR_TRACKING_DSN` (opcional) | (solo si se adopta error tracking) | |

---

## 5. Preparar el bot (wallet + fondos en Saigon)

Script: `contracts/scripts/setup-bot-wallet.ts` — genera una **nueva** EOA de testnet y la financia:

```bash
cd contracts
# Opción A: dejar que genere (imprime la private key) — la copias a `BOT_PRIVATE_KEY`
set DEPLOYER_PRIVATE_KEY=<tu-deployer-privada>
npx tsx scripts/setup-bot-wallet.ts

# Opción B: reutiliza una key existente
set DEPLOYER_PRIVATE_KEY=<deployer>
set BOT_PRIVATE_KEY=<bot-existing>
npx tsx scripts/setup-bot-wallet.ts
```

Ese script:
1. Crea/obtiene cuenta bot (deriva su dirección).
2. Si es nueva: te envía **0.5 RON** (gas) + **500 USDC** (para múltiples duelos en tiers).
3. Hace `approve(Vault, USDC)` + `deposit(USDC)` para el bot.

> La dirección del bot se puede derivar al arrancar el worker desde `BOT_PRIVATE_KEY`; no necesitas `BOT_ADDRESS` salvo override de la derived. **La key DEBE estar en Railway como `BOT_PRIVATE_KEY`** (sealed, no código).

---

## 6. Variables del frontend (Vercel)

| Variable | Valor Saigon |
|----------|--------------|
| `NEXT_PUBLIC_WS_URL` | `wss://worker-production-93ca.up.railway.app` (la que ya usa; si Railway recrea el servicio, se actualiza) |
| `NEXT_PUBLIC_VAULT_ADDRESS` | `0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e` (igual que worker) |
| `NEXT_PUBLIC_USDC_ADDRESS` | `0x067FBFf8990c58Ab90BaE3c97241C5d736053F77` |
| `NEXT_PUBLIC_CHAIN_ID` | `202601` |
| `NEXT_PUBLIC_WC_PROJECT_ID` | (tu proyecto WalletConnect) |
| (opc.) `NEXT_PUBLIC_MOCK_MODE` | ausente o `false` — el provider WS solo monta si WS_URL configurado |

> El `WsShell` del frontend monta `WebSocketProvider` **solo si `NEXT_PUBLIC_WS_URL` está establecida**; si la variable falta o el worker no responde, el UI muestra "Conectando al servidor…" (el síntoma original) aunque todo el backend esté vivo.

---

## 7. Verificación post-setup

```bash
# 1) Worker sano + Redis
curl https://worker-production-93ca.up.railway.app/healthz
# {"status":"ok","state":"ready"}
curl https://worker-production-93ca.up.railway.app/readyz
# {"checks":{"rpc":true,"redis":true},"stats":{"online":0,"queued":0}}
#    → si NO aparece "redis":true → REDIS_URL no conecta

# 2) Worker tiene bot habilitado (logs)
railway logs --service worker | Select-String "bot|worker:ready"
# worker:ready { botEnabled: true }
# Si aparece bot:disabled_by_network_gate → CHAIN_ID no es 202601 o gate bloquea

# 3) Repro matchmaking + bot
# - Depósito del jugador + navegar a /matchmaking
# - Consola: ws:connected→ ws:closed… nada; "Buscando oponente…" y el contador avanza
# - Tras ~5s (BOT_MATCH_DELAY_MS) → bot se une → match:found → countdown → /duel
# - Ver logs: "bot:joining" / "match:found" o "queue:bot_offered" (si consent)

# 4) Errores frecuentes
# - "Conectando al servidor…" + 1006 en bucle → worker caído O WS_URL mal en Vercel → revisa /readyz y NEXT_PUBLIC_WS_URL
# - no se unió el bot → BOT_ENABLED o key mal; gate
# - auth:failed → SIWE_DOMAIN / dominio del frontend no en allow-list (cambia dominio de Vercel)
# - events:polling_error / eth_getLogs "Invalid params" → 2 causas: (a) RPC caído → dRPC; (b) rango 500 > 200 → set RONIN_MAX_BLOCK_RANGE_POST_L2=200 (obligatorio con cualquier provider que limite a 200)
# - eth_getTransactionReceipt "Unknown block" (ocasional con dRPC) → latencia de propagación transitoria; la saga compensa y reintenta (fail-safe OK)
# - hard_exit (watchdog 120s) durante replay largo → normal; el checkpoint avanza y el replay se reanuda en el siguiente ciclo
```

---

## 8. Paso a mainnet (futuro)

Cuando se pase de testnet a mainnet **solo cambian**:

| Variable | Mainnet |
|----------|---------|
| `CHAIN_ID` | `2020` |
| `RONIN_RPC_URL` | endpoint mainnet (provider dedicado) |
| `VAULT_ADDRESS` / `USDC_ADDRESS` / `VRF_ADDRESS` | direcciones mainnet (ver `packages/shared/src/constants/addresses.ts`) |
| `TESTNET_VRF_ADDRESS` | **vacía** (o no puesta) — el worker no debe llamar `fulfillPending` en mainnet |
| `BOT_ENABLED` | `false` — gate mainnet la bloquea por política (fondos reales) |

El resto (frontend URLs, ALLOWED_ORIGINS, Redis) queda.

**Driver ambiental**: este runbook sirve mientras la web y el worker apuntan a testnet; no dejar `BOT_ENABLED=true` ni `TESTNET_VRF_ADDRESS` para mainnet.