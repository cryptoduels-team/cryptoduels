# Modelo de amenazas — Plataforma CryptoDuels

> **Clase: F (ficha técnica)**

Modelado: 2026-08-31 · Método: STRIDE sobre seis límites de confianza · Plantilla:
`docs/templates/threat-model.md` · Documento consultivo — las brechas se rastrean como
filas de checklist/issues; este archivo nunca bloquea un pipeline.
Andamiaje derivado de alfred-dev v0.7.0 (MIT) — ver docs/NOTICE-alfred-dev.md.

## Activos

| Activo | Valor | Dónde reside | Necesidad CIA |
|---|---|---|---|
| USDC del usuario (depósitos, fideicomisos, tarifas) | dinero real | `contracts/contracts/CryptoDuelsVault.sol` | C·I·A |
| Claves privadas del jugador | custodia total | solo billetera del usuario — nunca en el servidor | C·I |
| Identidad SIWE (dirección, sesión; JWT de login social Waypoint) | datos personales (RGPD) | `apps/worker/src/auth/`, claves de sesión Redis | C·I |
| Estado del duelo | corrección del juego | memoria del worker + colas de Redis | I·A |
| Billetera caliente del operador | gas para resoluciones | `apps/worker/src/operator/` signer | C·I·A |
| Integridad del VRF | justicia comprobable | `GameResolver` + coordinador VRF nativo de Ronin | I |
| Reputación de la plataforma | confianza del usuario | todo | I·A |

## Límites de confianza y STRIDE

> **Corrección (2026-10-25).** Este documento atribuía el VRF a Chainlink. CryptoDuels usa el VRF nativo de Ronin (`0x16a6…b778` mainnet, `0xa60c…d312` Saigon). Chainlink aparece solo en Ronin como CCIP (puente de USDC) y price feeds, no como proveedor de aleatoriedad.

### B1 · Navegador ↔ Next.js (HTTP, cargas útiles RSC)

| Categoría | Amenaza | Mitigación |
|---|---|---|
| Suplantación | sesión robada/falsificada | Firma SIWE verificada en el servidor por conexión (`apps/worker/src/auth/siwe.ts`: nonce, dominio, chainId, URI, expiración; EOA + EIP-1271); ruta de JWT de Waypoint validada por separado (`auth/waypoint.ts`) |
| Manipulación | HTML/script inyectado vía RSC o texto libre | CSP con nonce por petición (`apps/web/proxy.ts`); validación Zod con sanitización en cada límite de entrada |
| Repudio | falsa reclamación de "nunca deposité" | Los eventos on-chain `Deposited`/`Withdrawn` son la verdad fundamental; registros JSON estructurados con correlationId |
| Divulgación de información | filtración de tokens vía bundle/XSS | sin secretos en el env del cliente; los hooks secrets-guard + output-secrets-scanner mantienen las claves fuera del código y los registros |
| Denegación de servicio | inundación de peticiones | Protección de rate limiting de Next.js (skill `nextjs-rate-limiting-protection`), edge de Vercel por delante |
| Elevación | privilegio vía estado del cliente | modelo autoritativo del servidor — el cliente nunca decide resultados de dinero |

> **Nota (2026-11-21).** La identidad del rate-limit web (clave por IP) depende de que el
> edge de Vercel **sobrescriba** `x-forwarded-for` con la IP real del cliente (comportamiento
> oficial documentado, anti-spoofing). Migrar de plataforma, o activar Enterprise Trusted Proxy
> con cabeceras no validadas, **re-activa** el análisis de rotación de la clave XFF
> (security-audit run-2; candidato rechazado `internal-rate-limit:xff-key-rotation-bypass`).

### B2 · Navegador ↔ worker WebSocket

| Categoría | Amenaza | Mitigación |
|---|---|---|
| Suplantación | conectarse como otro jugador | firma SIWE del primer mensaje verificada en el servidor antes de cualquier handler; sesiones keyeadas por dirección |
| Manipulación | mensajes WS falsificados | esquemas de mensajes con discriminated-union de Zod validados por mensaje |
| Repudio | acciones de cola/cancelación renegables | correlationId en cada comando, registros estructurados para crear/resolver duelos |
| Divulgación de información | lectura de datos de duelo de otros | suscripción por sesión; el jugador solo ve sus propios duelos |
| DoS | inundación de mensajes, thrash de join/leave | token-bucket por conexión `apps/worker/src/ws/rate-limiter.ts`, aplicado **también antes de autenticar** (cubo `auth`); límites de cola; período de gracia por desconexión |
| Elevación | ops de matchmaking sin auth | el estado de auth genera límites en cada handler de comandos |
| Manipulación (CSWSH) | secuestro de WebSocket entre sitios | lista de permitidos de origen estricta `apps/worker/src/auth/origin-validator.ts` para el upgrade; el dominio SIWE usa una lista **exacta** aparte (un comodín de origen no autoriza una identidad) |

### B3 · Worker ↔ Redis

| Categoría | Amenaza | Mitigación |
|---|---|---|
| Manipulación | doble-match por split-brain entre instancias | extracción de pares con Lua atómico (`redis-queue-lua.ts`) + mutex por jugador (SETNX) + re-verificación on-chain `inDuel` |
| DoS | fallo de estado inconsistente | política fail-closed (ADR-0008 `docs/adr/0008-redis-fail-closed.md`): el matchmaking se pausa, sin fallback en memoria |
| Divulgación de información | sesiones filtradas | solo red interna, sin secretos en texto plano almacenados; los registros de sesión contienen la dirección de billetera, no datos de perfil |
| Suplantación | confianza de mensajes entre instancias | pub/sub auto-filtrado consciente de la instancia, fail-closed ante pérdida de pub/sub |

### B4 · Worker ↔ RPC de Ronin + billetera del operador

| Categoría | Amenaza | Mitigación |
|---|---|---|
| Elevación | robo de clave del operador → escrituras adyacentes a fondos | límite de volumen de 100 tx/h (`operator/volume-cap.ts`), cola de nonce serializada (`nonce-queue.ts`), umbrales de saldo HEALTHY≥5/CRITICAL<1/EMERGENCY<0.1 RON (`balance-monitor.ts`), manual de rotación de claves (skill `operator-wallet-management`) |
| Manipulación | manipulación de respuesta RPC / reorg | confirmación de eventos vía lecturas on-chain; backfill de `getLogs` con checkpoint y manejo de reorg (`events/listener-recovery-strategy`) |
| DoS | los límites de tasa RPC estancan la plataforma | circuit breaker (`infra/circuit-breaker.ts`), reintento/backoff, failover de endpoint |
| Repudio | "el backend pagó al ganador equivocado" | el operador nunca resuelve juegos VRF — solo `createDuel`, cancel, y observación; la resolución es on-chain |
| Manipulación | tx atascada/revertida | bumping de RBF, 10% por EIP-1559 con límites duros (`operator/rbf.ts`) |

### B5 · Billetera del usuario ↔ contratos

| Categoría | Amenaza | Mitigación |
|---|---|---|
| Manipulación | drenaje de unlimited-allowance vía front-run | flujos de approve de monto exacto, nunca ilimitado (skill `usdc-erc20-approval-flows`); USCC puenteado por CCIP no tiene ruta permit |
| Divulgación de información | recolección excesiva | el depósito necesita solo la dirección; sin nombre/correo electrónico en ningún lado |
| DoS | griefing vía spam de duelos | lock `inDuel` (un duelo activo por jugador), economía de la cuota de entrada, límites por tier |
| Elevación | abuso de clave de admin | el owner es multisig Gnosis Safe; las billeteras de tarifas son inmutables post-`initialize()`; `pause()` nunca puede bloquear `withdraw()`/`cancelDuel()` |
| Repudio | resultado disputado | semilla VRF on-chain, evento `DuelResolved`, semilla reproducible vía game plugins |

### B6 · Frontend ↔ eventos on-chain (verificación de resultado)

| Categoría | Amenaza | Mitigación |
|---|---|---|
| Manipulación | resultado de WS falso vs cadena | ruta `game-result-verification`: la notificación WS es optimista, `DuelResolved` on-chain es la autoridad; discrepancia → estado verified-mismatch |
| Suplantación | punto de RPC falso | chainId pinheado 2020 (mainnet) / 202601 (Saigon) direcciones según `packages/shared/src/constants/addresses.ts` |
| DoS | el resultado nunca llega | fallback de polling en el hook de verificación; el jugador siempre puede leer la cadena directamente |

## Invariantes que lo unen (`docs/product/SECURITY.md`)

`INV-Accounting` (sin filtración de fondos), `INV-InDuel`, `INV-VRFIdempotency` (las callbacks tardías/duplicadas son no-ops silenciosas), `INV-FeeExactness` (división floor, remanente al ganador — nunca perdido). Cubierto por suites de invariantes de Hardhat + Foundry; tests de propiedad nocturnos en `.github/workflows/property-tests.yml`.

## Brechas conocidas

| # | Brecha | Severidad | Responsable | Objetivo |
|---|---|---|---|---|
| G1 | La resolución de skill-game es de confianza (flujo de disputa post-MVP no implementado) | alta (solo pre-MVP) | producto | antes del lanzamiento de skill-game |
| G2 | Auditoría externa de `CryptoDuelsVault`/`GameResolver` aún no comisionada | alta | responsable | pre-mainnet (checklist grupo F) |
| G3 | Ejecución del playbook nunca ensayada de extremo a extremo ante un outage de Saigon en vivo | media | operaciones | primer drill — ver `docs/runbooks/` |
| G4 | Exposición a depeg/exploit de puente de USDC puenteado por CCIP mitigada solo por pausa + monitoreo de tier | media | responsable | monitorear; documentar respuesta con límite TVL |

## Revisión

- Próxima revisión en: cambio de contrato, nuevo tipo de juego, nueva integración externa,
  o trimestral — lo que ocurra primero.