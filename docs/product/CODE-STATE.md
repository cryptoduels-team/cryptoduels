# CryptoDuels — Estado del Código

> **Clase: F (ficha técnica)** — describe **cómo ES** el código hoy, no cómo debe ser.
>
> **Fecha de medición: 2026-10-26.** Si lees esto y la fecha tiene más de un mes, desconfía: pide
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

**Hueco del alcance de Biome:** su configuración es una **lista blanca de directorios**, no «todo
menos lo excluido». Un archivo fuera de esa lista nunca se comprueba y nada lo reporta. Probado con
una sonda en un directorio nuevo que contenía dos violaciones: `pnpm lint` salió con código 0 sin
detectar ninguna. Caso real en el repositorio: `abi-check.ts`, en la raíz, está versionado y **nadie
lo lintea**.

---

## 5. Deuda de seguridad activa

| Elemento | Estado |
|---|---|
| `next@^16.3.8` | **2 RCE críticos sin parchear.** El PR #1534 sube a `16.4.2` exacto |
| Waypoint (login keyless) | `apps/web/src/wallet/config/wagmi.ts:210` sigue montando la rama, activable con `NEXT_PUBLIC_WAYPOINT_CLIENT_ID` (`apps/web/.env.example:22`). Su backend está **apagado** desde 2026-10-16 |
| `apps/worker/src/auth/waypoint.ts` | Valida JWT contra ese backend apagado. Debe retirarse (ADR-0027) |
| `abi-check.ts` (raíz) | Versionado y fuera del alcance del lint |

Las tres primeras son **riesgos vivos**, no teoría: cualquiera puede activarse completando una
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

## 7. Métricas operativas del worker

| Límite | Valor actual |
|---|---|
| Partidas Pong concurrentes por proceso | **20** (40 jugadores) |
| Partidas de ajedrez concurrentes | **100** |
| Cola de emparejamiento por combinación | **100** |
| Conexiones por IP | **3** |
| Tope global de conexiones WebSocket | **ninguno** |

El detalle y el significado de estos límites están en [`CAPACITY.md`](CAPACITY.md) (clase N). Aquí
solo se registra el valor medido.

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

Cuando se repita una medición, se **añade una fila**; no se borra la anterior. Así se ve la
tendencia, que es lo único que dice si el proyecto avanza o se hunde.
