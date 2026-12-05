# CryptoDuels — Fases hacia producción

> **Status: normative** · **Clase N** · Versión **3.0** · Aprobado 2026-11-18 · Owner: director de producto
>
> Este documento define **en qué orden se construye y cómo se sabe que una fase está terminada**. No
> es una lista de tareas ni un registro de progreso.
>
> **Regla de este documento:** cada fase se define por **lo que debe ser verdad al terminarla**
> (criterios de salida observables), no por las tareas que la componen. Y desde v3.0, todo criterio
> se escribe en el **formato triple** de la norma de verificabilidad (§ siguiente): si un criterio
> no dice cómo se comprueba y qué evidencia queda, no es un criterio, es un deseo.
>
> **Qué NO vive aquí.** El estado de implementación —qué está hecho hoy— se consulta en el código, en
> sus tests y en [`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md). Un documento que marca
> casillas envejece cada semana; el código no miente. Ver §«Por qué no hay casillas».

---

## La norma de verificabilidad

> **Todo criterio de este documento es verificable de punta a punto y no produce falsos positivos.**

Cada criterio se escribe como un trío:

1. **Qué debe ser verdad** — la afirmación.
2. **Cómo se comprueba** — el comando, la lectura on-chain, el artefacto que se inspecciona.
3. **Qué evidencia queda** — lo que sobrevive al momento: hash de transacción, salida de comando,
   informe publicado, URL viva, query guardada.

Y cuatro reglas anti-falso-positivo, que son la razón de ser del formato:

- **La comprobación debe poder fallar.** Si no existe ninguna observación posible que hiciera
  fallar el criterio, no verifica nada. «El sistema es robusto» no es un criterio; «la suite X sale
  en 0 con la config del repo» sí.
- **El verificador no puede ser el autor.** Lo que una persona construyó, lo comprueba otra cuenta,
  otra herramienta o un tercero. El retiro sin backend lo firma una wallet que no es la del
  desarrollo; la expiración la ejecuta una cuenta ajena; la auditoría la firma una firma externa.
- **«Configurado» no es «verificado».** Una alerta configurada no ha despertado a nadie; una
  integración instalada no ha procesado nada real. El criterio se cierra con la primera evidencia
  de uso, no con la evidencia de instalación.
- **La evidencia sobrevive.** Un pantalla capturada no; un hash en el explorer, un informe con
  fecha, una query guardada con su resultado, sí.

---

## Dónde se opera en cada fase

Regla única, y se cumple **en código**, no solo en la intención:

> **Mientras la fase de endurecimiento no esté cerrada, CryptoDuels opera íntegramente en Saigon.
> Mainnet es una decisión posterior y separada.**

Quien la hace honesta es `contracts/rocketh/deploy-guard.ts`: rechaza desplegar en la cadena 2020
(Ronin mainnet) sin `CONFIRM_MAINNET_DEPLOY=true`. No es una nota al pie: es un guard que corta el
despliegue.

| Fase | Red | Por qué |
|---|---|---|
| 0. Fundación | Local / pruebas | No hace falta red para probar aritmética |
| 1. Testnet completo | **Saigon** | Es donde se comprueba que el flujo funciona de verdad |
| 2. Endurecimiento | **Saigon** | La auditoría y el multisig se cierran sin exponer dinero real |
| 3. Mainnet con límites | **Ronin mainnet** | Primera vez con dinero real, y con TVL cap |
| 4. Escala | Ronin mainnet | — |

---

## El eje: madurez hacia producción

Las fases no siguen un orden de construcción. Siguen un orden de **riesgo decreciente**: cada fase
reduce una clase de riesgo distinta antes de exponer dinero real a más gente.

| Fase | Qué riesgo cierra |
|---|---|
| **0. Fundación** | Que el dinero no cuadre |
| **1. Testnet completo** | Que un flujo no funcione de punta a punta |
| **2. Endurecimiento** | Que un fallo conocido nos alcance |
| **3. Mainnet con límites** | Que el daño sea grande si algo falla |
| **4. Escala** | Que el sistema no aguante la demanda |

Una fase no empieza hasta que la anterior está cerrada. No hay fases solapadas.

---

## El principio de autonomía

> **CryptoDuels trabaja para nosotros, no nosotros para CryptoDuels** (`VISION.md` §7.11).

Cada criterio de salida de este documento quita una dependencia humana. La fase siguiente no se
sostiene con más horas del director, porque las horas del director son el único recurso que no
escala.

**Dos lentes, una trampa.** «¿Camina solo?» son dos preguntas distintas:

- **Autonomía de código**: que el bucle —conectar, depositar, jugar, resolver, retirar— no necesite
  intervención. Verificada en Saigon: VRF propio (~10 s por duelo, ADR-0034), escalera de
  liquidación con dueño único (ADR-0033), `withdraw()` y `cancelDuel()` no pausables.
- **Autonomía de sistema**: código + un humano dormido + terceros. El código puede fallar
  ruidosamente a las 3 a.m. y el sistema solo camina si algo despierta al humano.

El código autónomo sin alerta verificada es un sistema dependiente. «Verificada» aquí significa lo
que dice la norma de arriba: no configurada — **una sonda sintética cruzó el pipeline completo y
despertó al humano**.

**La métrica.** «Camina solo» tiene definición numérica y es criterio de Fase 3: **cero duelos
`EXPIRED` por fallo técnico** en la ventana de operación, con `VISION.md` §8 fijando el techo sano
en < 1 %.

**Regla de priorización.** Entre dos tareas de esfuerzo comparable, gana la que quita más
dependencia humana por unidad de esfuerzo.

Las dependencias humanas del sistema — estado de cada una, con fecha — viven en
[`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md), no aquí.

---

## Fase 0 — Fundación

**Qué significa.** El motor del dinero existe, es correcto y está probado en aislamiento. Nadie
juega todavía; se valida que la aritmética y la custodia no tienen fugas.

**Criterios de salida.**

1. **Qué:** los cuatro invariantes de contrato ([`SECURITY.md`](SECURITY.md) §Invariantes) —
   contabilidad, unicidad de duelo, idempotencia del VRF, exactitud de la comisión — se verifican
   bajo tests. **Comprobación:** `pnpm --filter contracts test` con la suite de invariantes en la
   corrida. **Evidencia:** salida del comando con el recuento, en el log de CI o local.
2. **Qué:** las tablas de [`ECONOMY.md`](ECONOMY.md) cuadran en los seis tiers, sin polvo atrapado.
   **Comprobación:** los tests de exactitud de comisión por tier. **Evidencia:** la misma salida.
3. **Qué:** el retiro funciona sin backend. **Comprobación:** `withdraw()` minado en fork local sin
   proceso del worker arrancado. **Evidencia:** el test que lo ejecuta en la suite.
4. **Qué:** el código del dominio grita el dominio. **Comprobación:** el árbol de carpetas se lee
   «duelos, juegos, emparejamiento». **Evidencia:** el propio árbol (`apps/*/src`).

**No entra en esta fase.** Nada de UI, nada de despliegue, nada de mainnet.

---

## Fase 1 — Testnet completo

**Qué significa.** Todos los flujos existen de punta a punta con dos personas reales en Saigon.
Responde a «¿esto funciona?» antes de preguntar «¿esto aguanta?».

**Criterios de salida.** Los de [`VISION.md`](VISION.md) §9 para MVP en testnet, sin excepción:

1. **Qué:** un duelo de **cada juego activo** (cinco, [`SPEC.md`](SPEC.md) §5) completado de punta a
   punta con dos wallets reales. **Comprobación:** transacción `DuelResolved` por cada `gameType`,
   leída en el explorer de Saigon. **Evidencia:** los hashes, uno por juego.
2. **Qué:** el retiro funciona con el worker apagado. **Comprobación:** `withdraw()` minado dentro
   de una ventana de apagado documentada del worker. **Evidencia:** hash del retiro + la ventana de
   downtime en los logs de Railway.
3. **Qué:** la expiración y el reembolso los ejecuta una cuenta ajena al worker.
   **Comprobación:** `expireDuel` firmada por una tercera wallet; el receipt decodificado contra la
   tabla de `ECONOMY.md` (comisión, bounty, resto a partes iguales). **Evidencia:** hash con los
   logs decodificados.
4. **Qué:** cero hallazgos high o critical abiertos en el análisis estático de los contratos de
   fondos. **Comprobación:** Slither y Aderyn con la configuración del repo, **sin supresiones
   nuevas**; el triage documentado hallazgo a hallazgo. **Evidencia:** salida de ambos + triage.
5. **Qué:** el ciclo completo —depositar, entrar en cola, jugar, cobrar, retirar— corre sin que la
   plataforma aporte cripto en ningún paso (ADR-0022, ADR-0036). **Comprobación:** en la ventana de
   pruebas, ninguna tx del flujo sale de la wallet del operator; el VRF lo pagó `msg.value` del
   jugador. **Evidencia:** los hashes del ciclo con sus remitentes.

**No entra en esta fase.** Carga, optimización de rendimiento, ni pulido visual.

---

## Fase 2 — Endurecimiento

**Qué significa.** El sistema deja de depender de que nadie encuentre un fallo. Lo que se cierra
aquí no son features: son las formas en que el proyecto podría perder dinero o reputación.

**Criterios de salida.**

1. **Qué:** auditoría externa de los contratos de fondos completada; hallazgos high y critical
   cerrados o aceptados por escrito con su razón. **Comprobación:** informe publicado por la firma;
   cada hallazgo cerrado tiene su commit con test. **Evidencia:** el informe + los commits.
2. **Qué:** owner en multisig, no en EOA. **Comprobación:** `owner()` leído on-chain devuelve la
   multisig. **Evidencia:** la lectura + la tx de transferencia.
3. **Qué:** cero ítems `blocker` en [`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md).
   **Comprobación:** el checklist, que es clase F con fecha. **Evidencia:** su propio estado.
4. **Qué:** la regla de sin empates implementada (ADR-0029) en las cuatro rutas de ajedrez, el tope
   del punto de oro del Pong y la resolución de ambos desconectados. **Comprobación:** los tests de
   cada ruta en la suite, en verde. **Evidencia:** la salida de la suite.
5. **Qué:** términos, privacidad y jurisdicción publicados. **Comprobación:** las URLs responden
   públicamente. **Evidencia:** los enlaces.
6. **Qué:** la ruta de alerta al humano está **verificada, no configurada**. **Comprobación:** una
   sonda sintética (duelo falso expirado o error inyectado) cruza el pipeline de logs, dispara el
   monitor y la notificación llega al móvil del director (checklist B10/B18). **Evidencia:** el
   registro de la sonda + la notificación recibida, con fecha.
7. **Qué:** **30 días de operación probada en Saigon** (`VISION.md` §9): 30 días consecutivos con
   los monitores en verde, cero incidentes de fondos y duelos expirados < 1 % sostenida.
   **Comprobación:** query sobre la ventana completa de logs (Axiom) + el historial de duelos en
   cadena; un día se cuenta solo si el servicio estuvo arriba. **Evidencia:** la query guardada con
   su resultado y su ventana. Un día de pruebas exitosas no es operación probada; treinta seguidos,
   sí.

**Por qué el punto 4 es criterio de salida.** Mientras el código permita el empate por desconexión
mutua, dos cuentas coordinadas pueden no perder. Un sistema con esa puerta abierta no está
endurecido.

**No entra en esta fase.** Escala, marketing, ni crecimiento.

---

## Fase 3 — Mainnet con límites

**Qué significa.** Dinero real, con el alcance deliberadamente pequeño. La pregunta no es «¿cuánto
puede crecer?» sino «¿qué pasa si algo falla con dinero real dentro?».

**Criterios de salida.**

1. **Qué:** TVL cap activo desde el primer bloque. **Comprobación:** lectura on-chain del cap; el
   valor se fijó en el lanzamiento y se sube solo con datos. **Evidencia:** tx de configuración.
2. **Qué:** solo tiers de entrada pequeña activos; los altos se activan después, con historial.
   **Comprobación:** lectura de la configuración de tiers on-chain. **Evidencia:** tx de activación.
3. **Qué:** cero duelos `EXPIRED` por fallo técnico en la ventana definida de operación; el techo
   sano es < 1 % (`VISION.md` §8). **Comprobación:** query de logs sobre la ventana, con causa
   clasificada por duelo. **Evidencia:** la query guardada con su resultado.
4. **Qué:** el jugador ve el coste en RON antes de firmar la creación del duelo — la asimetría del
   VRF es visible, no una sorpresa en el recibo ([`ECONOMY.md`](ECONOMY.md) §asimetría).
   **Comprobación:** la UI muestra la estimación en el paso de confirmación; un test de componente
   lo fija. **Evidencia:** el test en la suite.
5. **Qué:** runbooks escritos para los incidentes conocidos, empezando por el saldo varado.
   **Comprobación:** cada runbook existe y el último tabletop registrado se ejecutó sobre él.
   **Evidencia:** el registro del tabletop con fecha.

**Qué bloquea el lanzamiento.** El gate detallado es [`PRE-MAINNET-CHECKLIST.md`](PRE-MAINNET-CHECKLIST.md)
(clase F, con fecha). La regla:

> **Ninguna condición marcada como bloqueante en el gate puede estar abierta cuando empieza la
> Fase 3.** Bloqueante es lo que, si falla, produce pérdida de dinero o imposibilidad de operar.

**Tres caminos que no dependen de la ejecución del agente** y se atacan pronto porque llevan
calendario externo: la auditoría externa, la multisig y custodia (decisión de signers: director), y
la base legal.

**No entra en esta fase.** Abrir todos los tiers, campañas de incentivos, ni leaderboard con
premio — bloqueado por la colusión sin mitigar DE PUNTA A PUNTA ([`SECURITY.md`](SECURITY.md)
§Colusión): un premio por volumen se fabrica con dos wallets propias. El detector de colusión
(T1, 2026-12-05) cubre la DETECCIÓN (P-BW) y la revisión humana está normada (P-BX), pero la
mitigación solo cuenta cuando un caso real ha pasado por las tres revisiones con decisión
registrada.

---

## Fase 4 — Escala

**Qué significa.** El sistema aguanta la demanda para la que fue diseñado: decenas de miles de
jugadores diarios y miles de concurrentes en pico ([`VISION.md`](VISION.md) §10).

**Dirección de la fase** — solo la dirección, deliberadamente:

1. **Sharding de Pong**: hoy el bucle corre en un proceso y el límite son 40 concurrentes
   ([`CAPACITY.md`](CAPACITY.md)); añadir réplicas no reparte partidas.
2. **Carga medida, no estimada**: el número publicado sale de una medición real por instancia.
3. **Tope global de conexiones WebSocket** por instancia.
4. **Colusión mitigada** antes de cualquier incentivo, leaderboard con premio o campaña.

**Regla de esta fase:** sus criterios de salida se escriben **al llegar a ella**, en el formato
triple de la norma de verificabilidad. Escribir hoy los detalles de una fase que no llega hasta
tener carga real sería inventar requisitos; lo que no se negocia es el formato: cuando se definan,
cada uno dirá cómo se comprueba y qué evidencia queda.

**Por qué es la última.** Escalar antes de endurecer multiplica el daño de cualquier fallo.
Escalar sin sharding es imposible, no caro.

---

## Tareas de arquitectura pendientes

Decisiones de estructura ya tomadas por el director; no bloquean fases por sí solas.

| Tarea | Por qué |
|---|---|
| **Arquitectura hexagonal explícita** | El dominio grita el dominio (cumplido), pero no hay capas `domain`/`application`/`ports`/`adapters`. Decisión del director: se quiere, como tarea futura |
| **Retirar RPS del código** | Fuera del catálogo (ADR-0029) pero sigue en `packages/shared` y `GameResolver` |
| **Extender el centinela del `struct Duel` a 12 campos** | Hoy cubre 8; los índices 8-11 no tienen test |

---

## Por qué no hay casillas

Este documento tuvo en v1.0 una lista con `[x]` y `[ ]`. Se eliminó por tres razones: **envejecía
cada semana** (llegó a auto-corregirse en el texto), **contradecía a la visión** (listaba token y
torneos, que `VISION.md` §6 declara exclusiones de diseño), y **duplicaba lo que el código ya dice**
(copiar el estado a mano solo produce errores).

Lo que sí vive aquí es lo que **no cambia al cambiar el código**: qué significa cada fase, qué debe
ser verdad para cerrarla, cómo se comprueba y qué evidencia queda. La evidencia misma vive fuera de
este documento — en la cadena, en los logs, en los informes — porque es ahí donde no se puede
escribir a mano lo que uno quisiera leer.

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-05 | Lista de tareas con casillas por fase de construcción. |
| 2.0 | 2026-10-26 | Reescrito por completo: eje de madurez, cinco fases, criterios de salida observables; fuera las casillas y el roadmap que contradecía la visión. |
| 2.1 | 2026-10-26 | Añade «Dónde se opera en cada fase» con el guard de mainnet. |
| 2.2 | 2026-10-26 | Añade «Qué bloquea el lanzamiento» y los tres caminos con calendario externo. |
| 2.3 | 2026-11-16 | Añade «El principio de autonomía»: dos lentes, métrica numérica, regla de priorización y mapa de dependencias humanas. |
| 3.0 | 2026-11-18 | Reescritura con el encargo del director: **todo criterio verificable de punta a punta, sin falsos positivos**. Nueva sección «La norma de verificabilidad» (formato triple: qué / cómo se comprueba / qué evidencia queda; cuatro reglas anti-falso-positivo: la comprobación debe poder fallar, el verificador no es el autor, configurado ≠ verificado, la evidencia sobrevive). Todos los criterios de Fases 0-3 reescritos en el formato triple. Fase 2 gana dos criterios: ruta de alerta **verificada por sonda sintética** y **30 días de operación probada** (desde `VISION.md` v3.0 §9). Fase 3: criterio del coste visible antes de firmar (asimetría VRF) sustituye al obsoleto monitoreo de bundler; Fase 4 queda en dirección-only con la regla de escribir sus criterios al llegar, en el mismo formato. Referencias alineadas con VISION v3.0 (§7.11, §8 <1 %, §9). |
