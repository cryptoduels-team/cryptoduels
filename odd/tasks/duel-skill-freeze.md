# Congelar la clasificación skill/azar en el duelo

La clasificación de un duelo se lee hoy de un mapping mutable durante toda su vida.
Doce sitios lo consultan, incluidos todos los caminos de resolución y la
cancelación. Voltear ese mapping con un duelo activo lo deja sin salida. El
precedente para arreglarlo ya está en el mismo struct: `feeBpsAtMatch`.

## Specs

**S1 — La clasificación se congela al crear el duelo.** `createDuel` y `joinDuel`
escriben en el duelo el valor de `isSkillGameType[gameType]` en el instante de la
creación. Todo lo que ocurre después lee ese valor congelado, nunca el mapping.
Justificación: es el mismo razonamiento que ya está escrito en el struct para
`feeBpsAtMatch` — «la comisión es un término del match, no un ajuste»; la
clasificación decide si hay oráculo y quién puede cancelar, que es igual de
determinante.

**S2 — El intent también congela su clasificación al abrirse.** `createDuelIntent`
guarda la clasificación vigente en ese momento y `joinDuel` la usa para decidir si
exige tasa de VRF. Motivo: `INTENT_TTL` son 60 segundos y el admin puede cambiar el
mapping dentro de esa ventana; hoy el que se une paga una tasa VRF real por un
duelo que el resolver rechazará.

**S3 — Los duelos e intents anteriores al cambio siguen funcionando.** El campo
congelado usa `0` como «no establecido» y cae al mapping, igual que
`feeBpsAtMatch == 0` cae a la tabla de tiers. Motivo: un duelo creado antes del
upgrade no tiene snapshot, y tratarlo como azar rompería un duelo de habilidad ya
en curso. Un valor `false` no puede distinguirse de «no establecido» si se usa un
bool, por eso el campo es `uint8`: 0 = legacy, 1 = azar, 2 = habilidad.

**S4 — El campo se añade al final del struct.** El storage es append-only: el nuevo
campo va después de `feeBpsAtMatch` en `Duel` y después de `open` en `DuelIntent`,
de modo que ningún desplazamiento de los campos existentes cambia. Motivo: es un
contrato UUPS y un reordenamiento corrompería el estado de todo duelo vivo.

**S5 — Voltear el mapping ya no rompe ningún duelo en curso.** Con la
clasificación congelada, `setSkillGameType` puede cambiar sin dejar duelos sin
salida. No se añade una guarda de `activeDuelCount`: congelar resuelve la causa y
una guarda solo la escondería.

**S6 — Los tests prueban el escenario del volteo.** Un test abre un intent,
voltea el mapping, se une y comprueba que el duelo resultante sigue cerrándose. Otro
voltea el mapping con un duelo de habilidad activo y comprueba que la resolución de
habilidad sigue funcionando. Sin estos dos, el cambio no está probado.

## Tasks

| ID | Spec | Ruta | Commit |
| --- | --- | --- | --- |
| T1 | S1, S3, S4 | `contracts/contracts/CryptoDuelsVaultAdmin.sol` — campos `skillAtMatch` y `skillAtCreation`, helper `_isSkillDuel` | `feat(contracts): freeze the skill classification on the duel` |
| T2 | S1 | `CryptoDuelsVault.sol` y `CryptoDuelsVaultIntents.sol` — escribir el snapshot al crear; leerlo en `joinDuel` | ídem |
| T3 | S1, S5 | `CryptoDuelsVault.sol` y `CryptoDuelsVaultSkill.sol` — los 12 sitios pasan a leer el snapshot | ídem |
| T4 | S6 | `contracts/test/skill-freeze.test.ts` — los dos escenarios de volteo | `test(contracts): pin the skill classification against a config flip` |
| T5 | S3 | Comprobar que un duelo legacy (snapshot 0) sigue resolviéndose por el mapping | ídem |

## Log

**L1 — Petición original del director, literal:**

> 3 ahora, merge y 2 en su propio PR.

Contexto: en la sesión anterior, el judgment-day sobre PR #1521 devolvió dos
warnings confirmados por ambos jueces (JD-001: el flag se relee en el join; JD-002:
`setSkillGameType` no tiene guarda), un hallazgo del juez B sobre tests del contador
(JD-004) y un aviso de despliegue (JD-005). El director eligió aplicar JD-005,
mergear #1521 y llevar JD-001/JD-002 a un PR propio, que es este.

**L2 — Implementación y verificación, 2026-10-22.**

- `skillAtMatch` (Duel) y `skillAtCreation` (DuelIntent) añadidos al final de cada
  struct, con `uint8` y tres valores: 0 legacy, 1 azar, 2 habilidad. Un `bool` no
  servía porque `false` es un valor válido y no puede distinguirse de «no
  establecido».
- `_isSkillDuel` y `_isSkillIntent` replican el patrón de `_matchedFeeBps`: si el
  snapshot es 0, cae al mapping.
- Los 12 sitios de lectura pasan a usar los helpers. El único que sigue leyendo el
  mapping es `_validateGameType`, y debe hacerlo: es la validación de admisión, no
  un término del duelo.
- Los índices del worker (`DUEL_FIELD`) apuntan a 0, 1, 2, 5, 6, 7 y 9, todos
  anteriores al campo nuevo, y sus comprobaciones son `length >= n+1`, no igualdad.
  Añadir al final los deja intactos; reordenar los habría roto en silencio.
- 6 tests nuevos en `contracts/test/skill-freeze.test.ts`. Mutación verificada: si
  `_isSkillDuel` vuelve a leer el mapping, fallan 2; si `joinDuel` vuelve a leerlo
  directamente, fallan otros 2.
- 691 tests de contrato verdes, `tsc` 0, paridad de ABI OK.
- **No cubierto**: un duelo escrito antes del congelado (snapshot 0). Crearlo exige
  escribir storage a mano, lo que haría que el test verificase su propia aritmética
  en vez del contrato. El fallback se revisa leyendo `_isSkillDuel`, y ningún duelo
  desplegado es anterior a este campo en ninguna cadena que controlemos.
- **Pendiente**: desplegar y comprobar en Saigon que un volteo real no rompe el
  duelo 1 (hoy de ajedrez, ACTIVE, en el vault `0x9889…af14`).
