# CryptoDuels — Estado del Código

> **Clase: F (ficha técnica)** · Versión **1.3** — describe **cómo ES** el código hoy, no cómo debe ser.
>
> **Fecha de medición: 2026-10-27.** Si lees esto y la fecha tiene más de un mes, desconfía: pide
> una medición nueva antes de sacar conclusiones.
>
> **Qué NO es este documento.** No formula reglas. La meta de la arquitectura está en
> [`ARCHITECTURE.md`](ARCHITECTURE.md) (clase N, manda sobre el código). Aquí solo se **mide la
> distancia** entre esa meta y la realidad de hoy.
>
> **Regla de convivencia:** si este documento y `ARCHITECTURE.md` no coinciden, **no hay
> contradicción**. `ARCHITECTURE` dice adónde vamos; este dice dónde estamos. Es normal que
> difieran: esa diferencia es el trabajo pendiente.

---

## Cómo se mide todo esto

Cada dato de aquí se puede reproducir. Los comandos, desde la raíz del repositorio:

```bash
# 1. ¿Existen capas hexagonales?
find apps packages -type d \( -name domain -o -name application -o -name ports -o -name adapters \) \
  -not -path "*/node_modules/*" | wc -l

# 2. ¿Cuántos archivos de duels/ están acoplados a infraestructura?
find apps/worker/src/duels -name "*.ts" -not -name "*.test.ts" | wc -l
grep -rlE "from 'viem'|from 'ioredis'" apps/worker/src/duels --include="*.ts" | grep -v ".test.ts" | wc -l

# 3. Tests por paquete
pnpm --filter ./apps/worker test
pnpm --filter ./apps/web test
pnpm --filter ./packages/shared test
```

Si un número de este documento no sale con estos comandos, **el documento está mal**, no el comando.

---

## 1. Estructura por dominio (screaming architecture)

**Estado: cumplida.** No hay `controllers/`, `services/` ni `repositories/`. La estructura nombra el
negocio, no la técnica.

| Ubicación | Carpetas de primer nivel |
|---|---|
| `apps/worker/src/` | `__tests__` `auth` `chess` `concurrency` `config` `duels` `events` `games` `health` `infra` `matchmaking` `monitoring` `Notifications` `operator` `testing` `vrf` `ws` |
| `apps/web/src/` | `auth` `config` `contracts` `design` `duel-intent` `duels` `games` `history` `landing` `lobby` `matchmaking` `practice` `security` `shared` `test` `wallet` `ws` |

Dos observaciones honestas sobre esta tabla:

- **`Notifications` empieza en mayúscula** mientras todas las demás van en minúscula. Es
  inconsistencia de nombres, no de arquitectura, pero rompe la convención.
- **`config`, `health`, `infra`, `monitoring`, `testing`** no son dominios de negocio: son
  infraestructura transversal. Conviven con los dominios sin distinción visible.

Ninguna de las dos cosas es grave. Se anotan porque una ficha técnica que solo dice cosas buenas no
sirve para nada.

---

## 2. Arquitectura hexagonal

**Estado: no iniciada.** La meta está en [`ARCHITECTURE.md`](ARCHITECTURE.md) §«Arquitectura
hexagonal — se aplica a todo el proyecto».

| Medición | Resultado |
|---|---|
| Carpetas `domain` / `application` / `ports` / `adapters` en todo el monorepo | **0** |
| Archivos en `apps/worker/src/duels/` que importan `viem` o `ioredis` | **20 de 26** |
| Archivos en `apps/web/src/games/` que importan `wagmi` o `next` | **1** (un mock) |

**Qué significa el 20 de 26 en la práctica.** La carpeta `duels/` mezcla dos cosas que deberían
estar separadas: reglas del juego (qué es un duelo válido, cuándo expira) y fontanería (hablar con
la cadena, leer de Redis). El efecto medible: probar una regla de duelo exige montar mocks de `viem`
y de Redis.

**Distancia al objetivo:** 0 de 4 capas creadas. Es la deuda de arquitectura más grande del
proyecto, y la que más caro se paga si se deja crecer.

---

## 3. Tests

| Paquete | Tests | Estado |
|---|---|---|
| `apps/worker` | **3060** (4 skipped) | Verde |
| `apps/web` | **2346** | Verde |
| `packages/shared` | **515** | Verde |
| **Total** | **5921** | Verde |

**Cómo leer esta cifra.** Es una red de seguridad real, y a la vez es la razón por la que la
migración hexagonal es cara: esos 5921 tests importan desde las rutas de hoy. Mover archivos los
rompe todos a la vez si se hace de golpe. Por eso la migración va **por módulos**, con la suite en
verde en cada paso.

**BDD:** 344 escenarios, **317 pasan y 27 fallan**. Los 27 fallos son **preexistentes** y no
bloquean el build (el gate de BDD no está activo en PRs). Causa medida: `operation.then is not a
function` en el mock de comprobación de saldo.

---

## 4. Lint

| Ámbito | Herramienta | Estado hoy |
|---|---|---|
| Raíz, `packages/`, `apps/worker`, `contracts/`, `specs/`, `scripts/`, `skills/` | Biome (`pnpm lint`) | **Verde, 0 errores** |
| `apps/web` | ESLint (`pnpm --filter ./apps/web lint`) | **Rojo: 11 errores, 17 avisos** |

Los 11 errores de `apps/web` son todos de reglas de React 19 en código anterior
(`useEffectEvent` llamado fuera de un Effect, funciones impuras durante el render, refs leídas
durante el render). **El CI no ejecuta ese comando**, por eso llevan tiempo invisibles.

**Hueco del alcance de Biome.** Su configuración es una **lista blanca de directorios**
(`files.includes`), no «todo menos lo excluido». Un archivo fuera de esa lista nunca se comprueba
y nada lo reporta: probado con una sonda en un directorio nuevo con dos violaciones, `pnpm lint`
salió con código 0 sin detectar ninguna.

Medido el 2026-10-27, con las dos listas de `files.includes` leídas juntas: **71 archivos de código
estaban fuera del lint antes de tocar nada**, y **59 siguen fuera** después de ampliar la lista con
`subgraph/`, `tests/`, `.github/scripts/` y `.railway/` (los otros 12 ya entran por el PR #1551). Los 59
restantes son las dos carpetas `e2e-integration`, la config de una herramienta externa y un huerfano en
la raiz.

La cifra anterior en este documento decia 37 y era falsa por una razón concreta: `apps/web/e2e-integration/`
(31 ficheros) está **cubierto positivamente** por `apps/**` y luego **excluido** por
`!**/e2e-integration`. Preguntar a biome «¿este path está ignorado?» no ve una negación que un patrón
positivo acaba de anular. Eso es exactamente lo que hace ahora `scripts/check-lint-scope.mjs`.

| Zona | Ficheros | Cómo se llegó ahí |
|---|---|---|
| `scripts/e2e-integration/` | 26 | excluido **a propósito** con `!**/e2e-integration` |
| `subgraph/` | 7 | la carpeta no estaba cuando se dibujó la lista |
| `apps/web/e2e-integration/` | 31 | lo descubrió el guard: cubierto por `apps/**` y anulado por `!**/e2e-integration`, así que el primer conteo no lo vio |
| `tests/load/` | 2 | nunca se añadió |
| `.github/scripts/`, `.railway/` | 1 + 1 | nunca se añadieron |

El origen de la lista es **contingente, no una decisión de calidad**: la restricción la introdujo
`889cc58a` (2026-08-20) con el mensaje *«Restrict biome.json to only scan TS/JS source»* en el mismo
commit que formateaba *«1500+ files»*. La lista refleja lo que ya estaba formateado ese día. Por eso
`subgraph/`, creado después (`666e95a0`), quedó fuera **sin que nadie lo decidiera**: así es como el
código nuevo se escapa del contrato sin romper nada visible.

Probado con la lista ampliada. Dos datos que corrigen la impresión fácil:

- **No es deuda de «nunca se miró», pero tampoco de «código rebelde».** `@cryptoduels/subgraph` **no se
  puede type-checkar con `tsc`**: `graph-ts` publica fuentes `.ts` que usan intrínsecos de
  AssemblyScript (`u64`, `i32`) que `tsc` no resuelve, y su propio `moduleResolution: node` ya es
  rechazado (TS5107). Que el paquete no tenga script `type-check` es **deliberado, no un olvido** — y su
  verificador real ya existe: `.github/workflows/subgraph.yml` corre `graph codegen`, `graph build` y
  `graph test`; `pnpm --filter @cryptoduels/subgraph test:node` pasa (5/5). Lo que no pasaba por ningún
  lado era el lint. Ninguna regla `lint/*` explica más de 5 de los errores iniciales.

Al excluir el código generado, quedan **8 ficheros con 15 hallazgos**, en tres cestas que no deben
mezclarse: 3 falsos positivos de diseño (`import { BigInt } from '@graphprotocol/graph-ts'` — la API
de graph-ts *se llama* así, va en un `overrides` con motivo, no en el código), 8 mecánicos
(`.github/scripts/patch-request.js`, `tests/load/ws-matchmaking.ts`, un test del subgraph), y **4 en
la contabilidad del índice** (`subgraph/src/mapping.ts`: un `==` al comparar quién ganó, una aserción
non-null y dos variables sin usar junto al bloque que debería registrar comisiones). Los cuatro
últimos no viajan en un PR de formato: deciden qué ve el jugador en el leaderboard.

Y una trampa que hay que escribir antes de que alguien caiga: **`biome --write` sobre `subgraph/**`
reescribe el código generado versionado** (`subgraph/generated/`), y no de forma inofensiva —
convierte `import { BigInt }` en `import { type BigInt }`, es decir una importación de valor en
importación de tipo, en AssemblyScript donde esos nombres se construyen en runtime. Hace falta
`!**/subgraph/generated`; la ausencia de esa línea mientras `!**/contracts/generated` sí existe
dice cómo se mantuvo la lista: por susto, no por criterio.

Merece su propio PR. La exclusión de `e2e-integration` sigue necesitando un motivo escrito: hoy es
muda.

---

## 5. Deuda de seguridad activa

| Elemento | Estado |
|---|---|
| `next` | **Parcheado en `main`.** PR #1534, mergeado 2026-10-27: `next` 16.4.2 exacto, que cubre GHSA-2464-fhr4-w9xw y GHSA-673q-mjm6-r5xr (versión parcheada oficial: 16.4.1, consultada en la API de advisories). Cero alertas abiertas de `next` en Dependabot |
| Waypoint (login keyless) | `apps/web/src/wallet/config/wagmi.ts:210` sigue montando la rama, activable con `NEXT_PUBLIC_WAYPOINT_CLIENT_ID` (`apps/web/.env.example:22`). Su backend está **apagado** desde 2026-10-16 |
| `apps/worker/src/auth/waypoint.ts` | Valida JWT contra ese backend apagado. Debe retirarse (ADR-0027) |
| `abi-check.ts` (raíz) | **Eliminado.** Cuatro líneas con un error de tipos deliberado y `export const marker`, cero referencias, sin lint ni `tsc` que lo cubrieran. Su intención —que un nombre de función equivocado del ABI no compile— ya la vigila `scripts/check-abi-parity.ts` contra el contrato compilado |
| `subgraph/src/mapping.ts` (fee) | **Parcheado en el PR #1557 (pendiente de merge).** Antes `halfFee` se calculaba bajo «Track fees paid (split evenly)» y se descartaba; `totalFeesPaid` se escribía una sola vez con `0`, así que el índice reportaba comisiones en cero siendo la comisión el único ingreso. Ahora player 1 acumula la mitad truncada y player 2 el resto, de modo que la suma de ambas atribuciones es exactamente el `fee` emitido (regla «remainder to last» de `money-decimal-handling`). Se añade además **guarda idempotente** en `handleDuelResolved` (`duel.status == 'RESOLVED'` → return), pedida por un verificador independiente: los contadores son aditivos y una entrega duplicada del evento duplicaría dinero y victorias. Cinco casos matchstick (impar, par, acumulación, cero, re-entrega). **No ejecutados aquí:** `graph test` necesita Linux, y el director prohibió WSL de forma permanente (memoria global `preference/never-use-wsl`): en este puesto no hay forma de correrlos. Solo el job `Subgraph test` de `subgraph.yml`, u otro Linux que nombre el director, puede darles verde. El histórico ya indexado conserva `0` hasta un reindex |
| `subgraph/subgraph.yaml` (source) | **H0: el índice escuchaba una dirección que no es el vault.** Tenía `address: 0xf46e56fd…` y `startBlock: 47760690`, pero el proxy vivo de Saigón es `0x7779d43095d3eee830b77aee9914e340d4253f20` — coinciden `packages/shared/src/constants/addresses.ts:44`, `contracts/deployments/saigon/CryptoDuelsVault_Proxy.json` (`receipt.blockNumber` = `0x36209b4` = **56756660**) y `ENVIRONMENTS.md` v2.0 medido en cadena el 2026-10-26. `0xf46e56fd…` no está en el registro de despliegue: vive en `SUBGRAPH-DEPLOY.md`, en el runbook `qa-saigon-railway-setup.md` (como default de `VAULT_ADDRESS`) y en `scripts/e2e-integration/recover-stuck-duel.ts`. Corregido en el PR #1558. **Consecuencia:** con el manifest viejo el índice no indexaba nada, y así es como el defecto de comisiones de #1557 sobrevivió sin que nadie lo viera. **Operación pendiente:** cambiar `source.address` invalida el estado indexado, así que hay que crear un deployment nuevo, no continuar el viejo (receta en `SUBGRAPH-DEPLOY.md`) |
| `subgraph/src/mapping.ts` (expiración) | **Parcialmente corregido en #1558 (verificado 2026-10-27).** Corrección de un claim falso mío: `DuelResolvedByFallback` **sí** se indexaba, porque `executeFallback` delega en `_resolveDuelWithSeed` y ese emite `DuelResolved` (`CryptoDuelsVaultSkill.sol:131-136`). El hueco real era la expiración: `expireDuel` retiene la comisión (`_distributeFee(fee)`, `CryptoDuelsVault.sol:214-220`) y la emite en `DuelRefunded(…, feeKept, bounty)`, y ese evento no tenía handler ni entrada en el ABI podado. Añadido `handleDuelRefunded` (idempotente por `duel.fee !== null`) con el reparto `accrueFees` compartido y cuatro casos. **Lo que sigue mintiendo:** `DuelExpired` no tiene handler y el duelo expirado queda en `ACTIVE`, porque `enum DuelStatus` solo tiene `ACTIVE`/`RESOLVED`/`CANCELLED` y escribir `CANCELLED` sería falso (cancelar devuelve la comisión, expirar la retiene). Añadir `EXPIRED` es cambio de schema ⇒ reindex: **decisión del director**, hoy barata (sin mainnet) y cara mañana |
| `subgraph/src/mapping.ts:139` | Riesgo latente al pulir lint: `winnerHex == player1Hex` **es correcto en AssemblyScript** y cambiarlo a `===` sería un defecto grave. `String` sobrecarga `==` con `@operator("==") __eq` (compara contenido) y usa `===` dentro solo para identidad de referencia — evidencia: `node_modules/assemblyscript/std/assembly/string.ts:109-116`. Con `===`, dos cadenas hex de igual contenido no son la misma referencia, la comparación daría `false` siempre y **todo duelo se adjudicaría al `else`, es decir al jugador 2** |
| `.deepsec/` (workspace de escaneo) | Reducido de **19 alertas (8 high)** a **6 (1 high, 3 moderate, 2 low)** en el PR #1555: `@modelcontextprotocol/sdk` 1.32.0, `zod` 4.6.7, `undici` 7.30.1, `body-parser` 2.4.0. **Queda 1 high sin vía limpia:** `zod@3.24.4` lo exige `@vercel/sandbox@1.10.2`, que lo pinhea exacto, y la línea 1.x termina ahí; `deepsec` (2.0.10 y la última 2.3.10) pide `@vercel/sandbox: ^1.9.0`. Forzar `>=3.9.0` sería un override cross-major sobre una ruta (sandbox de Vercel) que no se puede ejercitar aquí. Se espera la migración de upstream. La excepción de cooldown expira el 2026-10-29 |

La fila de `next` está resuelta en `main` y se conserva como registro de qué se debía cerrar. Las demás son **riesgos vivos**, no teoría: cualquiera puede activarse completando una variable de entorno que está declarada como si fuera configuración normal, o leyendo un leaderboard que hoy reporta comisiones en cero.
variable de entorno que está declarada como si fuera configuración normal.

### Rotación de secretos: no hay procedimiento escrito

| Qué falta | Estado |
|---|---|
| Proceso documentado para rotar la clave del operator | **No existe** |
| Proceso para rotar la contraseña de Redis | **No existe** |
| Proceso para rotar las API keys (RPC, WalletConnect, Vercel) | **No existe** |
| Inventario de qué secretos existen y dónde viven | **No existe**, más allá de las 39 variables de `.railway/railway.ts` |

**Qué significa esto en la práctica.** Si mañana se filtra la clave del operator, la única persona que
sabe qué hacer eres tú, y el camino de recuperación no está escrito en ningún sitio. Un secreto
filtrado no es solo un incidente de seguridad: es un incidente **operativo**, porque hay que sacar el
dinero del alcance de esa clave sin dejar de atender a los jugadores.

**Lo único decidido hoy:** las claves se rotan solo en el panel o la CLI de Railway, nunca en
documentos ni en git. Eso es una costumbre, no un procedimiento.

**Decisión del director (2026-10-26):** se registra como deuda y **no se resuelve ahora**. Se resuelve
antes de mainnet, cuando haya dinero real que proteger.

### Infraestructura de cadena disponible pero sin operar

| Elemento | Estado medido |
|---|---|
| EntryPoint ERC-4337 v0.6 en Ronin mainnet | Desplegado, contador de transacciones = **1**: desplegado una vez, **nunca usado** |
| EntryPoint v0.7 | Desplegado |
| Bundler en producción | **Ninguno** |
| Paymaster en producción | **Ninguno** |

La infraestructura base existe y el servicio no. Es la diferencia entre «hay carretera» y «hay
transporte»: nadie ha operado un bundler en esta cadena todavía.

---

## 6. Atascos conocidos

| Atasco | Efecto |
|---|---|
| `affected-tests` gate | **Inestable**: falló 2 veces y pasó 2 con el mismo árbol |
| Gate de BDD | Rojo por los 27 fallos preexistentes |
| Gate de E2E | Rojo por incumplimiento WCAG en el lobby |
| Gate de property-tests | Rojo: 3 fallos en `duel-reaper-settle-rule` |
| Gate de hooks | Rojo: `notification channel down` |

Ninguno de estos gates está activo en PRs (por eso no bloquean). Están **rojos en silencio**, que es
peor que estar rojos a la vista: dan la impresión de que existen y no protegen nada.

---

## 7. Límites del sistema

Registro único de límites, exigido por [`CAPACITY.md`](CAPACITY.md) §«El registro de límites». Un
límite que no esté aquí no existe.

| Límite | Valor | Dónde se declara | ¿Configurable? | ¿Por proceso o global? |
|---|---|---|---|---|
| Partidas Pong concurrentes | **20** | `packages/shared/src/games/pong/constants.ts:46` | **No** (constante) | Por proceso |
| Partidas de ajedrez concurrentes | **100** | `config/env-schema.ts:170` | Sí | Por proceso |
| Cola de emparejamiento por combinación | **100** | `matchmaking/redis-queue.ts:65` | Sí | **Global** (Redis) |
| Espera máxima en cola | 60 s | `config/env-schema.ts:115` | Sí | — |
| Conexiones por IP | **3** | `config/env-schema.ts:116` | Sí | **Por proceso** (ver hallazgo H2) |
| Tope global de conexiones WebSocket | **no existe** | — | — | — |
| Tamaño máximo de mensaje | 4 KB | `ws/server.ts` | — | — |
| Heartbeat | 30 s | `ws/heartbeat.ts` | — | — |
| Mensajes por minuto (general) | 60 | `ws/rate-limiter.ts` | — | — |
| Entrada de pala en Pong | 30/s | `ws/rate-limiter.ts` | — | — |
| Violaciones antes de desconectar | 3 | `ws/rate-limiter.ts` | — | — |
| Backpressure (general / Pong) | 64 KB / 8 KB | `ws/sessions.ts`, constantes Pong | — | — |

### Lo que la tabla revela

**Solo dos de los cuatro límites que importan son configurables**, y el más restrictivo de todos
—las 20 partidas de Pong— es una constante en código compartido. Los otros dos (ajedrez, cola) sí
están en el esquema de entorno.

Combinaciones de colas reales: **6 tiers × 5 tipos de juego = 30** (no «10 tiers × ~3 juegos» como
decía la versión anterior de `CAPACITY.md`, que acertaba el total por casualidad: los dos factores
estaban mal y se compensaban).

---

## 8. Bloqueos de escalado (incumplimientos de CAPACITY)

Las tres entradas de esta sección son incumplimientos **concretos** de los corolarios de
[`CAPACITY.md`](CAPACITY.md). No son opiniones: cada una tiene su línea de código.

### H1 — El límite de Pong no se puede ajustar sin recompilar

`PONG_MAX_CONCURRENT_GAMES = 20` vive en `packages/shared/src/games/pong/constants.ts:46` y **no**
está en `config/env-schema.ts`, a diferencia del ajedrez.

**Efecto:** subir el número de partidas exige tocar código compartido, recompilar y desplegar. Es un
ajuste operativo disfrazado de cambio de producto. Viola el corolario 1.

### H2 — El límite de conexiones por IP se multiplica por el número de instancias

`apps/worker/src/ws/server.ts:111-121` cuenta las conexiones por IP en un `Map` **en memoria del
proceso** (`this.connectionsByIp`).

**Efecto:** con 3 instancias, el límite real pasa de 3 a 9 conexiones por IP, y nadie lo sabe porque
el mensaje de error sigue diciendo 3. Es un límite de seguridad que deja de serlo al escalar. Viola
el corolario 2.

### H3 — El estado de una partida de Pong no se persiste

`apps/worker/src/games/pong/game-manager.ts:77` guarda las partidas en un `Map` en memoria. No hay
checkpoint de estado de juego.

**Efecto:** la muerte de una instancia pierde las partidas que estaba simulando. El dinero está a
salvo (vive on-chain) y el flujo de expiración las cierra con reembolso, así que **no se pierde
dinero** — pero la partida se pierde, y esa instancia no se puede sustituir en caliente sin afectar
a quien estaba jugando. Viola el corolario 4 en su parte de disponibilidad, no en la de dinero.

**Ninguno de los tres es grave con el uso actual.** Los tres impiden crecer, y por eso están aquí y
no en una lista de deseos.

---

## 9. Servicios de alojamiento en desarrollo

Estado real hoy: servicios mínimos, la mayoría gratuitos. Esto **no es un plan de producción**, es
la foto del entorno de desarrollo.

| Servicio | Para qué | Plan actual | Límite que muerde |
|---|---|---|---|
| **Vercel** | Frontend | Free | Ancho de banda y horas de cómputo incluidas. **El plan gratuito es solo para uso no comercial** |
| **Railway** | Worker | ~5 USD/mes | Crédito de uso mensual. Una instancia de 0.5 GB × 1 vCPU corriendo 24/7 cabe con holgura |
| **Axiom** | Logs | Free | Volumen de ingesta mensual |
| **Redis** | Estado, colas, sesiones | — | Según proveedor |

### Dos notas honestas sobre esto

**Axiom está bien integrado, y no por casualidad.** El worker no habla con Axiom: habla **OTLP**, la
convención estándar de OpenTelemetry (`OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` en
`apps/worker/src/infra/otel-logs.ts`). Eso significa que cambiar de proveedor de logs es cambiar una
variable de entorno, no reescribir código. Es la decisión correcta y conviene mantenerla.

**El plan gratuito de Vercel deja de servir al cobrar.** Su licencia limita el uso a proyectos no
comerciales. Mientras el proyecto esté en desarrollo da igual, pero el día que se cobre por jugar,
o se pasa a un plan de pago o se está incumpliendo el contrato del proveedor. No es un problema de
capacidad: es un problema legal, y conviene tenerlo anotado antes del lanzamiento, no después.

---

## Registro de mediciones

| Fecha | Qué se midió | Resultado |
|---|---|---|
| 2026-10-26 | Capas hexagonales | 0 |
| 2026-10-26 | Acoplamiento en `duels/` | 20 de 26 |
| 2026-10-26 | Tests | 3060 worker / 2346 web / 515 shared |
| 2026-10-26 | Lint raíz | 0 errores |
| 2026-10-26 | Lint `apps/web` | 11 errores, 17 avisos |
| 2026-10-26 | Alcance del lint | Lista blanca: un directorio nuevo no se lintea |
| 2026-10-26 | BDD | 317 pasan / 27 fallan (preexistente) |
| 2026-10-26 | Límites configurables | 2 de 4 lo son; el de Pong es constante en `shared` |
| 2026-10-26 | Límite de conexiones por IP | En memoria del proceso: se multiplica por el nº de instancias |
| 2026-10-26 | Estado de partidas Pong | En memoria, sin checkpoint |
| 2026-10-26 | Tests k6 existentes | 2 scripts, 5 y 10 usuarios virtuales, 30 s |

Cuando se repita una medición, se **añade una fila**; no se borra la anterior. Así se ve la
tendencia, que es lo único que dice si el proyecto avanza o se hunde.
