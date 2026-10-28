# Design master → real Pen design system

Feature: `design-master-system-refactor`. Branch: `design/master-system-refactor`.
Scope: only `design/`. No file under `apps/`, `packages/` or `contracts/` changes.

## Specs

S1 — Request (verbatim, 2026-10-28): «ahora vamos con una tarea concreta que merece su
propia rama por si tenemos que retroceder en caso de gravedad: refactorizar todo el diseño
de CryptoDuels. Puedes usar Pen CLI/MCP, que lo tenemos. En la carpeta design tienes el
archivo master con todo el diseño. Aplícalo correctamente usando Pen. Te recomiendo leer
los docs de pen.dev para más información sobre cómo proceder»

S2 — Alcance decidido por el director: el trabajo es el documento `.pen`, no la app. «El
master pasa a ser un design system real: variables usadas de verdad, componentes con
ref/descendants/slots y temas día/noche.» `apps/web` no se toca en esta rama.

S3 — Git decidido por el director: «Sí: trackear design/*.pen en esta rama», porque la rama
existe para poder retroceder ante una gravedad.

S4 — Pen es la única vía de edición. Nada de reescribir el JSON a mano: ids, `ref` y
`descendants` son estructurales y `design/README.md` advierte que una edición manual rompe
referencias sin error de validación. Vía válida: `pen interactive` headless con `execute()`,
o el MCP `pen` si la app de escritorio está conectada.

S5 — Los docs de pen.dev mandan sobre cualquier creencia: orden de lectura aplicado
`read_skill()` → `pen-schema.md` → `execute.md` → `guide/components.md` →
`guide/design-system.md`.

S6 — La entrega textual sigue siendo `design/HANDOFF-v2.md`: es lo que lee un revisor. Si
un token, un componente o una regla cambia, el handoff lo refleja en el mismo commit.

S7 — Defectos medidos que esta rama cierra (cifras de `audit.mjs`, 3.458 nodos sin el
archivo v1):
  a. **0 instancias de componente.** Existen 7 `reusable` en `DS2 — Componentes` (622
     nodos) y las 19 pantallas reconstruyen la misma UI a mano.
  b. **Sin eje de temas.** `themes` no está definido; día y noche se duplican por valor.
  c. **88 hex hardcodeados** que ya son un token declarado (`#0B0F0D` x37 → `$ink-900`,
     `#141A17` x32 → `$ink-800`, …).
  d. **22 fuentes literales** (`Geist Mono` x12, `Archivo` x5, `Geist` x5) que ya tienen
     variable `$font-*`.
  e. **La escala de radios no cubre el uso real**: `cornerRadius: 1` x63, `4` x26, `2` x18,
     `3` x17 frente a `$r-sm/md/lg/xl/pill` = 6/10/16/24/999.

S8 — Bloqueo conocido y no negociable en prosa: `design/cryptoduels-master.pen` pesa
1.962.107 bytes y 52.407 líneas. El gate pre-commit de tokens
(`scripts/hooks/check-staged-token-size.mjs`, límite 20.000 bytes) **no** excluye `*.pen`,
y el gate pre-push F3-G7 (400 LoC diferencial) tampoco. Trackear el archivo sin tocar esos
gates hace imposible el primer commit. Cambiar un gate es un trabajo propio, con su test.

## Tasks

| ID | Spec | Ruta | Estado |
| --- | --- | --- | --- |
| T1 | S3, S8 | Copia de seguridad verificada por hash antes de cualquier escritura | done |
| T2 | S8 | Excluir `*.pen` de los dos gates en un work unit propio | done |
| T3 | S7a, S4 | Instanciar los 7 componentes existentes en las 19 pantallas con `ref` + `descendants` | pending |
| T4 | S7a | Añadir la familia de acción como componente real (Button/Primary S/M/L) en `02.11` | done |
| T5 | S7b | Eje `themes: { mode: [light, dark] }` y una sola definición de token por clima | done |
| T6 | S7c, S7d | Sustituir los 88 hex y las 22 fuentes literales por sus variables | done |
| T7 | S7e | Resolver la escala de radios: decidir si 1/2/3/4 son tokens o errores, y corregir | done |
| T8 | S6 | Actualizar `design/HANDOFF-v2.md` y `design/README.md` con lo que cambie | done |
| T9 | S7 | Re-medir con `design/tools/pen-audit.mjs` y probar que las cifras bajaron | done |
| T10 | S7a | El componente repetido de verdad es la **barra de navegación**: 12 pantallas con
la misma firma (64 de alto, padding [0,64]) frente a un maestro desincronizado (padding 32). Maestro corregido; instanciar las 12 queda como T11 | done |
| T11 | S7a | Instanciar `Nav Bar` en las 12 pantallas (una variante de landing mide 76/80) | pending |

## Decisiones abiertas

D1 — **Corregido el 2026-10-28: no era un defecto de producto.** El recuento de radios fuera
de escala (20 x13, 26 x3, 12 x11, 8 x9, 14 x2, 70 x2, 99 x1) se había medido sobre **todo**
el documento, y casi todo estaba dentro de `99 — Archivo v1` y de `DS1 — Fundamentos`, que
documenta la escala cruda a propósito. Acotado a las pantallas reales queda **un solo nodo**:
un `Dot` de 10×10 en la portada, con radio 99 sobre 5 posibles, es decir ya era un círculo.
Mapeado a `$r-pill`: **0 píxeles de diferencia** en las 20 pantallas. Lección repetida en
esta rama: medir siempre acotado a los frames de producto, porque el archivo v1 infla
cualquier cifra y hace parecer grave lo que no se puede tocar.

D3 — `cornerRadius: 1` x63, `4` x26, `2` x18, `3` x17 **no son contenedores**: son barras
de 5–6 px (`Bars`), marcas de 13–16 px y la fila de muestra de la escala en `DS1`. No
entran en la escala global; convertirlas en tokens sería vocabulario para un solo uso.

D2 — **Las 26 llamadas a la acción no son un componente repetido, son una receta a 12
tamaños.** Medido: 26 frames con `fill: $brand` en 16 pantallas, con alturas 34/40/46/48/50/
52/54 y paddings 14/18/24/26/28 (más 2 badges pill de 20×20 con «1», que no son botones).
Instanciarlas una a una exigiría unos 8 overrides por instancia, que es peor que no tener
componente. El valor real está en normalizar a **3 tamaños** y después instanciar, y eso
cambia píxeles aprobados: es decisión del director, no del agente.

## Cierre medido (T9)

Medición final con `node design/tools/pen-audit.mjs report design/cryptoduels-master.pen`,
frente a la foto del inicio de la rama:

| Cifra | Antes | Ahora |
| --- | --- | --- |
| Nodos (sin archivo v1) | 3.458 | 3.468 (+10 de la familia nueva) |
| Variables declaradas / usadas | 30 / 30 | 34 / 34 |
| Eje de temas | ninguno | `mode: [dark, light]` |
| Hex igual a un token | 88 | **0** |
| Fuentes literales | 22 | **0** |
| Radios literales que ya eran token | 195 | **0** |
| Componentes reutilizables | 7 | 10 |
| Instancias de componente | 0 | 0 (bloqueado por D2) |
| Pantallas idénticas píxel a píxel | — | **20 / 20** |

Lo que **no** está hecho, y por qué: instanciar componentes en las pantallas (D2), promover
el resto de specimens a `reusable` (T10) y normalizar los radios fuera de escala (D1). Los
tres cambian píxeles aprobados por el director; ninguno se hizo en silencio.

L16 — T4 acotado tras medir: se añadió solo la familia que el producto repite de verdad
(acción primaria a 36/44/52). Promover chips, campos, filas, toast y vacío a `reusable`
queda como T10: no hay pantalla que los instancie todavía y hacerlo antes de la decisión
D2 sería crear vocabulario sin uso.

L17 — Verificación de T4 sin mirar el PNG: este modelo no procesa imágenes, así que el
chequeo visual se hizo con `Get` + `ctx.bounds`: 0 nodos con `problems`, sección 1456×135,
botones 79/91/99 × 36/44/52, todos dentro del Stage (100 de alto con 24 de padding). Los
docs de pen.dev recomiendan justamente eso antes que una captura.

L18 — Defectos del repo arreglados de paso, con autorización del director («procede… con
los defectos»):
  a. `check-file-size.test.mjs` INT.3/INT.4 eran **change detectors** sobre archivos reales:
     INT.3 exigía que `message.ts` pasara de 400 LoC (hoy tiene 44) e INT.4 que
     `game-manager.ts` no las pasara (hoy tiene 403). Reescritos con un fixture propio en
     `tmpdir` (401 líneas vs 400): el test posee el número y ya no puede envejecer. Par de
     frontera: mismo fixture, una línea de diferencia, resultados opuestos.
  b. Ese archivo **no estaba en `pnpm test:hooks`**, así que sus rojos nunca se veían.
     Cableado: la suite pasó de 370 a 423 tests, verde.

L20 — D1 ejecutado y **desmentido por la medición**: al acotar a pantallas de producto, los
radios fuera de escala eran del archivo v1 y del specimen `DS1`. Quedó 1 nodo (`Dot` 10×10,
99→`$r-pill`, ya era un círculo) y **0 píxeles de diferencia**. El primer intento sin filtro
tocó 46 nodos del archivo v1 — que no se edita — y el verificador de píxeles lo delató: 0
frames cambiados, señal de que lo tocado no se estaba viendo. Revertido y rehecho.

L21 — T10 replanteado por medición: promover chips, campos, filas, toast y vacío a componente
no tenía adoptante y era el mismo teatro que los 26 CTA. Lo que sí se repite es la **barra de
navegación**: 12 pantallas con firma idéntica (alto 64, padding [0,64]) y una 13ª con
76/80. El maestro `Nav Bar` tenía padding 32, así que ni siquiera describía la realidad:
corregido a [0,64]. Instanciar las 12 queda como T11, porque cada una necesita sus
`descendants` y la verificación de píxeles ya no puede ser «idéntico» sino «idéntico salvo
los overrides declarados». **Ninguno es de este trabajo**: el diff de la rama no toca
`apps/`, `packages/`, `subgraph/` ni `contracts/` (comprobado con
`git diff --name-only main...HEAD`), e incluye un `tests/game-name.test.ts` inexistente que
rompe `subgraph`. El gate completo está rojo en la base; arreglarlo es otra rama.

L1 (2026-10-28) — Petición original del director: ver S1.

L2 — Respuesta del director al cuestionario de alcance: refactorizar el `.pen` como design
system real; no tocar la app en esta rama.

L3 — Respuesta del director sobre git: trackear `design/*.pen` en esta rama.

L4 — Corrección propia antes de escribir: un primer conteo por regex de shell informó «0
usos de variable». Era falso: el patrón se rompió en el shell. Medición real con
`.tmp/pen/audit.mjs`: las 30 variables se usan, 0 referencias desconocidas. El defecto real
no es la ausencia de variables, es la mezcla (S7c/S7d) y la ausencia de instancias y temas
(S7a/S7b).

L5 — `audit.mjs` se queda en `.tmp/pen/` (ignorado por git). Si la re-medición de T9 debe
sobrevivir a la rama, se mueve a `design/` como herramienta rastreada.

L6 — T6 ejecutado con `execute()` sobre el documento real: 110 nodos reescritos (88 color +
22 fuente), exactamente lo que predecía la medición. Verificado en el candidato antes de
promoverlo y de nuevo en el archivo final: 0 hex iguales a un token, 0 fuentes literales.
Los 201 hex restantes son **variantes con alfa** (`#FFFFFF12`, `#5AA2F014`, …): el formato
.pen solo permite opacidad por el canal alfa del hex, así que no son deuda, son la forma
correcta de escribir opacidad.

L7 — Bloqueo de gates resuelto en `e3e69714` (exención `.pen` en el gate de tokens y en
F3-G7, con un caso de test por gate) y canvas rastreado en `7e47770a`. Sin eso la rama no
podía tener ni un commit, que era justo el motivo por el que el director la pidió.

L8 — T7 midió antes de decidir, y la hipótesis inicial era falsa: los radios `1/2/3/4` no
son contenedores descuidados sino barras de 5–6 px, marcas de 13–16 px y una fila de
muestra de la propia escala. El hueco real era otro: `9999` x99 frente a `$r-pill` = 999.
Mapeados a token 195 nodos (`9999`/`999`→`$r-pill`, `24`→`$r-xl`, `16`→`$r-lg`,
`10`→`$r-md`, `6`→`$r-sm`); el recuento de nodos no cambió (3.458) y los valores fuera de
escala quedan como decisión abierta D1.

L9 — T5 ejecutado en dos pasadas. Primera: 7 roles con valor por clima (`background`,
`background-surface`, `background-card`, `background-elevated`, `text-primary`,
`text-secondary`, `line`), 468 nodos reenlazados a rol, y `theme: light` en los 5 frames de
clima día. Segunda: 37 nodos marcados `theme: dark` porque son islas nocturnas dentro del
landing (el `Hero Ticket` es `$ink-900` sobre página hueso), y con el clima del frame se
habrían vuelto texto oscuro sobre panel oscuro.

L10 — El verificador falló antes que el diseño, y eso salvó el trabajo: `pen-audit.mjs`
leía el `theme` del propio nodo e ignoraba el heredado, así que reportó 202 cambios
falsos. Corregido, la primera pasada mostró 37 cambios REALES (las islas nocturnas).
Resultado final medido: `compare` sobre 4.640 nodos → «every rendered value identical».
Ese es el test que faltaba: prueba que el refactor cambió el modelo de tokens y ni un píxel.

L11 — Límite conocido del verificador: `compare` clavea por **id de nodo**, así que sirve
para T5/T6/T7 (no recrean nodos) y **no** servirá tal cual para T3, donde sustituir un
subárbol por una instancia cambia ids. Para T3 hace falta una huella por geometría y texto.

L12 — Resuelto en `design/tools/pen-audit.mjs` (rastreado): `report` mide la deuda y
`compare` prueba que un refactor no cambió ningún valor renderizado. Es la herramienta de
T9 y la razón por la que esta rama puede afirmar algo sin capturas de pantalla.

L13 — T3 se replanteó por medición, no por comodidad. Antes de instanciar nada se contaron
las llamadas a la acción: 26 frames con `fill: $brand` repartidos en 16 pantallas, con 12
combinaciones distintas de altura y padding (34–54 px, 14–28). No son un componente
repetido: son la misma receta a 12 tamaños. Instanciarlas una a una pediría ~8 overrides
por nodo, y un sistema donde cada instancia sobrescribe ocho propiedades es peor que no
tener sistema. Lo que falta es la **escala**, y elegirla cambia píxeles aprobados: D2.

L14 — El verificador de T3 resultó ser otro, y más fuerte: `Export` a PNG es
**byte-determinista** (dos exports del mismo frame dan el mismo sha256 y el mismo tamaño).
Eso convierte 20 hashes en una prueba de nivel de píxel, muy superior a la huella por
geometría que había planeado. La huella por geometría queda descartada.

L15 — Límite de los gates aprendido en esta rama: `biome.json` sí se formatea aunque no
esté en `files.includes`, y `check-lint-scope.mjs` rechaza cualquier carpeta nueva con
código que el linter no cubra. Las dos cosas se resolvieron cubriendo `design/tools/**`,
no añadiendo una excepción.

L16 — T4 acotado tras medir: se añadió solo la familia que el producto repite de verdad
(acción primaria a 36/44/52). Promover chips, campos, filas, toast y vacío a `reusable`
quedó como T10: sin pantalla que los instancie y antes de decidir D2, sería vocabulario
sin uso.

L17 — Verificación de T4 sin mirar el PNG: este modelo no procesa imágenes, así que el
chequeo se hizo con `Get` + `ctx.bounds`: 0 nodos con `problems`, sección 1456×135,
botones 79/91/99 × 36/44/52, todos dentro del Stage (100 de alto con 24 de padding).

L18 — Defectos del repo arreglados con autorización del director: INT.3/INT.4 de
`check-file-size.test.mjs` eran change detectors sobre archivos reales (`message.ts` tiene 44
LoC, no >400; `game-manager.ts` tiene 403, no ≤400) y se reescribieron con un fixture propio
en `tmpdir` — 401 líneas contra 400, par de frontera. Además ese archivo **no estaba en
`pnpm test:hooks`**, que es por lo que sus rojos no se veían: cableado, la suite pasó de 370
a 423 tests, verde.

L19 — `pnpm ci:local` en esta rama: 5 PASS, 3 FAIL (`web-tests`, `coverage`, `subgraph`),
1 SKIP (`slither`). Ninguno es de este trabajo: el diff no toca `apps/`, `packages/`,
`subgraph/` ni `contracts/`, e incluye un `tests/game-name.test.ts` inexistente que rompe el
subgraph. El gate completo está rojo en la base; arreglarlo es otra rama.

L20 — D1 ejecutado y **desmentido por la medición**: acotado a pantallas de producto, los
radios fuera de escala eran del archivo v1 y del specimen `DS1`. Quedó 1 nodo (`Dot` 10×10,
99→`$r-pill`, ya era un círculo) y **0 píxeles de diferencia**. El primer intento, sin
filtro, tocó 46 nodos del archivo v1 —que no se edita— y el verificador de píxeles lo
delató: 0 frames cambiados, señal de que lo tocado no se estaba viendo. Revertido y rehecho.

L21 — T10 replanteado por medición: lo que se repite de verdad es la **barra de navegación**,
12 pantallas con firma idéntica (alto 64, padding [0,64]) y una 13ª en 76/80. El maestro
`Nav Bar` tenía padding 32, así que ni describía la realidad: corregido a [0,64] con 0
píxeles de diferencia en las 20 pantallas. Instanciar las 12 queda como T11: cada una
necesita sus `descendants` y el verificador ya no puede exigir «idéntico» sino «idéntico
salvo los overrides declarados».

L22 — D2 aplicado con autorización explícita, y con el verificador reorientado: como los
píxeles **deben** cambiar, el criterio ya no es «idéntico» sino «idéntico más lo declarado
y sin recortes nuevos». Resultado: 16 de 20 frames cambian y los problemas de layout de
pantalla siguen siendo los mismos 12, así que la normalización no rompió nada. Los PNG
quedan en `design/.tmp/pen/pix-d2/` porque este modelo no ve imágenes: la revisión estética
es del director, y revertir es un commit.