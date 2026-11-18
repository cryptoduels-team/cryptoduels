# queue-entry-payments — el jugador paga todo: una entrada por jugador, sin intenciones

Origen: el director pide eliminar las intenciones de duelo y que el jugador pague todo al entrar
en la cola. Decisión de diseño en `docs/adr/0036-entry-per-player-replaces-duel-intent.md`.

Hallazgo que define el alcance (verificado 2026-11-16): **el lobby en producción ya usa intenciones**
(`LobbyContentInner.tsx:304` monta `DuelIntentSection`), y `LiveMatchmaking` —la UI de la cola— no
la monta nadie: solo la importan sus tests. Por tanto esto no es borrar código muerto: es cambiar el
flujo vivo. Esa es la razón de que sea un upgrade de contrato con ADR y no una limpieza.

## Specs

- **S1 — «Nosotros no ponemos nada nunca. Todo debería correr a cargo del jugador, siempre».**
  Ninguna transacción del camino normal de un duelo la firma el operator. Aceptación: crear duelo,
  pagar el fee del VRF, resolver y reembolsar son enviados por un jugador o por cualquiera con un
  incentivo; el operator no aparece en ninguno.

- **S2 — «El jugador pague todo al unirse a la cola».** Al entrar se bloquea la apuesta de su saldo
  y nada más. Aceptación: `enterQueue` descuenta exactamente el importe del tier y suma a
  `totalEscrow`; no se mueve RON del jugador en ese momento.

- **S3 — «Que comience el duelo directamente cuando lo empareje».** Al haber dos entradas
  compatibles, la transacción que crea el duelo la envía cualquiera (típicamente el cliente de uno de
  los dos). Aceptación: `createDuel` sin rol, exige que ambos estén esperando el mismo tier y juego,
  consume ambas marcas de forma atómica, y una segunda llamada para el mismo par no crea un segundo
  duelo.

- **S4 — «Que ya ponga esa comisión también para que se devuelva el dinero en el caso de que haya un
  bug, caiga el worker y viceversa».** La devolución se financia con la comisión del propio duelo y
  paga a quien la ejecute. Aceptación: `expireDuel` sigue permissionless, cobra la comisión del tier,
  paga el bounty (hoy 0,1 USDC) topado a la mitad de lo que queda tras la comisión, y devuelve el
  resto a los dos jugadores. Nada de esto cambia con la entrada.

- **S5 — «Las intenciones hay que eliminarlas».** No queda ninguna función, tipo ni UI de intención.
  Aceptación: `createDuelIntent`, `joinDuel` y `cancelDuelIntent` no existen; `pgrep`/`git grep` de
  `DuelIntent` solo devuelve el histórico del ADR y las migraciones de storage.

- **S6 — ningún camino nuevo para atrapar dinero.** Una entrada vive como máximo 10 minutos y
  `leaveQueue` la devuelve siempre, incluso en pausa. Aceptación: test de que tras el TTL el importe
  se puede recuperar sin intervención; test de que `leaveQueue` no se pausa.

## Tasks

| ID | Spec | Tarea | Ruta | Commit |
|---|---|---|---|---|
| T1 | S2, S6 | **Contrato: entrada de cola.** `enterQueue(tierId, gameType)`, `leaveQueue()`, `renewEntry()`, TTL 10 min, storage nuevo con hueco. Tests: bloqueo exacto, devolución, no pausable, TTL vencido. | contracts | — |
| T2 | S3 | **Contrato: `createDuel` permissionless con doble readiness.** Consumo atómico, mismo tier y juego, idempotente por par, sin `onlyRole`. Tests: doble llamada, par cruzado, readiness insuficiente, skill vs azar. | contracts | — |
| T3 | S5 | **Contrato: borrar intenciones.** Vaciar storage (sin romper el layout), quitar las tres funciones y sus eventos. `storage:check` verde. | contracts | — |
| T4 | S1 | **Worker: emparejar entradas, no firmar.** El matcher deja de llamar `createDuel`; publica el par y dispara la creación del lado del cliente. Tests de que no se envía ninguna tx del operator en el camino normal. | worker | — |
| T5 | S5 | **Web: un solo flujo.** El lobby firma `enterQueue`, espera, y al emparejarse envía `createDuel` con el fee. Se borra `DuelIntentSection`, `JoinIntentPanel`, `useCreateDuelIntent`, `useJoinIntent` y `LiveMatchmaking` con sus tests. | frontend | — |
| T6 | S1, S4 | **Verificación end-to-end en Saigon** con dos wallets reales: entrar en cola, emparejar, crear, resolver, y un duelo que expira con reembolso. Sin esto no se declara hecho. | contracts + worker | — |

**Orden obligatorio, corregido por el límite de bytecode**: T1 → **T3** → T2 → T4/T5 (en paralelo) → T6.

Medido el 2026-11-16: con la entrada de cola añadida el vault compila en **24 560 bytes** frente al
límite EIP-170 de **24 576**: 16 bytes de margen. La entrada ya obligó a recortar
`releaseExpiredEntry` (el jugador siempre puede salir con `leaveQueue`, así que no aportaba garantía).
**T2 no cabe sin borrar antes las intenciones**: sus ~2-3 KB son el espacio que necesita
`createDuel` permissionless. Por eso el borrado (T3) va antes que la creación nueva (T2), y por eso
ambos forman un solo upgrade: no se pueden desplegar por separado.

**Lo que no entra**: verificación del emparejamiento (el worker sigue decidiendo el par; un worker
comprometido puede emparejar dos jugadores cualesquiera del mismo tier — documentado como riesgo
aceptado en el ADR). Tampoco sesiones de firma anticipada (C12 del checklist), que son lo que quitará
la segunda firma.

## Log

- **L1 (2026-11-16, director):** «La intención de duelo hay que borrarla. Por tanto, hay que trabajar
  la forma de que el jugador pague todo al unirse a la cola. Nosotros no ponemos nada. Tal vez […]
  que el jugador pague por adelantado para que comience el duelo directamente cuando lo empareje con
  otro jugador. Y fuera. Y que ya ponga esa comisión también para que se devuelva el dinero en el
  caso de que haya un bug, caiga el worker y viceversa». Después: «adelante. Lo apruebo. Procede con
  el plan completo. Y las intenciones hay que eliminarlas».
- **L2 (2026-11-16, verificación previa):** el lobby vivo usa intenciones; la UI de cola
  (`LiveMatchmaking`) no la monta nadie. El camino de cola con `createDuel` del operator paga gas y
  fee del VRF desde nuestra wallet y no lo ofrece ninguna pantalla. `operatorDuelCreationDisabled ==
  false` en Saigon.
- **L3 (2026-11-16, T1+T3 ejecutados en el contrato):** la entrada de cola existe
  (`enterQueue`/`leaveQueue`/`renewEntry`, TTL 10 min) y las intenciones ya no existen. El compilador
  forzó el orden: el vault compilaba en 24 560 bytes con 16 de margen, y los mocks de los tests de
  upgrade tampoco cabían; borrar las intenciones libera ~3 KB y deja 21 585 bytes. `releaseExpiredEntry`
  se retiró (el jugador siempre puede salir). `CryptoDuelsVaultAdmin` estaba en el cap de 400 líneas,
  así que eventos y errores se movieron a `CryptoDuelsVaultDeclarations` (sin storage, layout intacto).
  Suite de contratos: 676/676. **Deuda nombrada**: `contracts/scripts/e2e-chance-duel.ts`,
  `e2e/duel-saigon.ts` y `e2e/keeper-saigon.ts` siguen llamando `joinDuel` y fallarán en runtime hasta
  T2/T6, que es cuando el camino de creación vuelve a existir.
- **L4 (2026-11-16, restricción de despliegue):** T4 y T5 **no se pueden separar**. Si el worker
  llama a `createDuelFromQueue` mientras los jugadores entran por Redis y no por la cola on-chain,
  revierte `NotReady`; y si se queda con `createDuel`, seguimos pagando gas y fee. Peor: **actualizar
  el proxy antes de T5 rompe el producto**, porque el lobby vivo llama `createDuelIntent`, que ya no
  existe en el contrato nuevo. Orden obligatorio: T5 + T4 en el mismo release → desplegar web y
  worker → **después** el upgrade del proxy → **después** `disableOperatorDuelCreation()`.
  Nada de esto está desplegado: el vault en Saigon sigue siendo el anterior, así que el sistema
  desplegado es coherente y solo la rama representa el estado futuro.
- **L5 (2026-11-16, T4+T5 son atómicos por un riesgo de doble cobro):** el paso 3 de la saga
  (`create-duel-saga-steps.ts` → `submitCreateDuel`) es donde el operator firma `createDuel`, y
  `createDuel` **debita `balances[p1]` y `balances[p2]`**. Con la entrada de cola, la apuesta ya está
  en escrow. Si durante la transición el worker crea un duelo mientras el jugador conserva saldo
  libre, el jugador paga **dos veces** por un solo duelo: una en `enterQueue` y otra en `createDuel`.
  Si es el cliente el que crea primero, el `createDuel` del worker revierte por saldo insuficiente y
  no pasa nada; pero el caso contrario cuesta dinero real. Por eso worker y web van en el mismo
  release, y por eso `disableOperatorDuelCreation()` cierra la puerta **después** de desplegar, no
  antes.
- **L6 (2026-11-16, tamaño real de T4, medido):** el cambio de la saga es pequeño (un paso: firmar →
  avisar `match:commit_required`), pero la **infraestructura de test del worker asume que el worker
  crea el duelo**: 15 archivos y 235 tests en `src/ws/saga` y `src/matchmaking` (mocks de
  `duelCreator.createDuel`, aserciones de `txHash`, receipt, VRF timeout de creación, compensación).
  Aplicado el cambio, **70 tests pasan a rojo**; revertido, 235/235 en verde. Por eso T4 no es un
  slice pequeño: incluye reescribir esa infraestructura al modelo «un jugador crea y el evento
  anuncia». Y no admite un slice intermedio seguro: solo entrar en la cola ya cobra dos veces, porque
  la apuesta queda en escrow y el worker sigue debitando `balances`.
- **L7 (2026-11-16, T4 y T5 ejecutados):** el worker ya no firma: la saga notifica
  \`match:commit_required\` a ambos jugadores (rol "creator" para ambos, el contrato resuelve quién
  gana) y el anuncio llega por el evento \`DuelCreated\`, que no depende de nadie. 15 archivos de test
  con conducta eliminada se borraron; los de conducta conservada (dedup, compensación, check inDuel)
  se reescribieron al nuevo observable. 2 archivos de producción muertos tras el cambio
  (fast-path de receipt y su check) eliminados. La web tiene el módulo \`queue/\`: \`useEnterQueue\`,
  \`useLeaveQueue\`, \`useRenewEntry\`, \`useCreateDuelFromQueue\`, \`useQueueEntry\`, \`QueueSection\`
  montada donde estaba \`DuelIntentSection\`. El estado WS guarda \`commitRequired\` (rival, juego,
  tier, expiración). ABI compartido: fragmentos de cola + mutability pins. Suites: contratos 685/685,
  worker 2986 pass, web 2503 pass, coberturas sobre umbral en ambas apps.
- **Ventana de despliegue (corrección de L4):** con la cola on-chain, el orden "web+worker antes del
  upgrade" deja una **ventana de emparejamiento roto**: la web nueva llama \`enterQueue\`, que el
  vault viejo no tiene. Es simétrico al orden inverso (el lobby viejo llama \`createDuelIntent\`, que
  el vault nuevo no tiene). En Saigon la ventana se acepta; en mainnet habrá que coordinar el cutover
  o añadir un feature flag de entrada a cola. Anotado para el plan de despliegue, no para esta rama.
- **Follow-up UX nombrado:** la página \`/matchmaking\` (\`LiveMatchmaking\`) no renderiza el CTA de
  crear al llegar \`commit_required\`; el CTA está en el lobby. Funciona porque el duelo se anuncia
  por evento, pero la página queda en "buscando". Corregir antes del E2E de dos jugadores reales.
- **L8 (2026-11-16/17, T5 ejecutado):** la web tiene el módulo \`queue/\`: \`useEnterQueue\`,
  \`useLeaveQueue\`/\`useRenewEntry\`, \`useCreateDuelFromQueue\`, \`useQueueEntry\` y \`QueueSection\`
  en el punto de montaje de la expuesta \`DuelIntentSection\`. El ABI compartido declara los
  fragmentos de cola con mutability pins (createDuelFromQueue payable; enter/renew no). El módulo
  \`duel-intent\` completo se borró junto con el panel huérfano \`PlayerDuelPanel\`. El flujo de
  escritura compartido vive en \`useQueueWrite\` (entrada/salida/renovación).
- **Corrección de producción encontrada por la migración de tests:** \`useQueueEntry\` hacía
  destrukturación array sobre un struct que viem devuelve como objeto con nombres (\`raw[0]\` era
  \`undefined\`); el parser acepta ambas formas ahora. El arnés wagmi (\`test/wagmi-harness.tsx\` +
  \`harness-receipts.ts\` + \`harness-constants.ts\`) volvió a ser la base de los tests de cola,
  con dos semánticas restauradas (receipts scripts y confirmación de bloque).
- **Ventana de despliegue (L7, mantiene):** la web nueva llama \`enterQueue\`, que el vault viejo
  no tiene; y la web vieja llama \`createDuelIntent\`, que el vault nuevo no tiene. En Saigon la
  ventana se acepta; en mainnet, cutover coordinado o flag.
- **Follow-up UX pendiente:** \`/matchmaking\` (\`LiveMatchmaking\`) no renderiza el CTA de crear al
  recibir \`commit_required\`; el CTA vive en el lobby. Arreglar antes del E2E de T6.
- **Estado de la rama:** contratos 685/685, worker 2986/2986, web 2503/2503, coberturas sobre
  umbral, todos los gates de pre-push en verde.
- **L9 (2026-11-17, T6 preparado y BLOQUEADO por la secuencia de release):** los tres scripts
  Saigon (`e2e-chance-duel.ts`, `e2e/duel-saigon.ts`, `e2e/keeper-saigon.ts`) ya conducen la cola
  (dos `enterQueue` + un `createDuelFromQueue`) y compilan; el script de chance además verifica que
  ambas entradas quedan consumidas. Lo que falta no es código, es permiso y orden:
  1. merge de la rama a `main` (decisión del director),
  2. deploy de la web y el worker (llevan `enterQueue`/`createDuelFromQueue` y el matcher sin firma),
  3. **después** upgrade del proxy en Saigon (si se hace antes, el lobby desplegado —que aún llama
     `createDuelIntent`— deja de funcionar),
  4. `disableOperatorDuelCreation()` cuando 1-3 estén verificados,
  5. ejecutar `npx tsx scripts/e2e-chance-duel.ts` y `npx tsx scripts/e2e/duel-saigon.ts` con las dos
     claves reales; el segundo incluye el duelo que expira y se reembolsa.
  En el vault actual el primer write falla con "function not found": es la señal honesta, no un bug.
- **L10 (2026-11-17, ejecución real en Saigon):** la secuencia de release se cumplió en orden.
  1. **PR #1714** mergeado → `a8382c883`. El check de CI en rojo era el **billing de GitHub Actions**
     (el job nunca arrancó, «recent account payments have failed»), no el código; la validación real
     fue `ci:local` 15/15.
  2. **Deploy**: Railway `worker` (`e48814cf`) y `keeper` (`5ffee4f4`) en `SUCCESS` a las 09:52:35Z;
     `/healthz` → `{"status":"ok","state":"ready"}`. Vercel producción con `a8382c88`.
  3. **Upgrade del proxy** vía `scripts/upgrade-vault-v13-queue-entry.ts` (nuevo, con dry-run y
     `--apply`): impl `0xd1c92b298fffeaf4db3cd4bb2dd5df5da03ec54d`, deploy tx `0xf33f0e13…`,
     `scheduleUpgrade` `0x84d5b63a…`, `executeUpgrade` `0x60b15a46…`. `upgradeDelay` en Saigon es **0**,
     pero se usó el camino auditado (schedule+execute) igual. Post-verificación: fingerprint de bytecode
     (192 bytes de inmutables enmascarados), **storage sin deriva** (coordinator, duelCounter 20,
     expirationBlocks 900, bounty 100000, vrfFee 0.0041, operatorDisabled), `queueEntryOf` responde.
  4. **E2E de la cola**: duelo 21 creado por el jugador con `createDuelFromQueue`, resuelto en
     **9 343 ms / 2 bloques** (SLA 60 s), seed VRF real `8720715…`, premio 1,8 USDC, fee 0,2 USDC, y
     **ambas entradas consumidas** (`queueEntryOf` → 0).
  5. **`disableOperatorDuelCreation`** ejecutado (tx `0x3ee16093…`). **Irreversible**, así que el script
     se niega si `isReadyFor` no responde — cerrar la puerta sin la vía del jugador viva dejaría el
     sistema sin forma de crear duelos.
- **Hallazgo de código muerto:** `DuelCreator.createDuel` + `ViemVaultAdapter.createDuel` siguen
  cableados en `bootstrap.ts` y en los resolvers de ajedrez/pong (que solo usan `resolveSkillDuel`),
  pero **ningún sitio de producción los llama** desde T4. Ahora que el operator está cerrado, una
  llamada accidental revierte en vez de cobrar dos veces. Limpiarlo es un follow-up, no un riesgo.
- **Corregido en el arnés E2E** (`e2e/duel-saigon.ts`): hardcodeaba `JOIN_VALUE = 1 RON` y asumía
  wallets con fondos, así que fallaba tras gastar gas. Ahora lee `vrfFeeFallback` del vault y fondea a
  ambos jugadores desde el deployer.
- **Defecto de UI detectado en producción:** `QueueSection` en estado idle muestra «Entrada — USDC»
  con un guion fijo en lugar del importe del tier. Cosmético; pendiente.
- **Deuda de tests de integración:** `apps/web/e2e-integration/fixtures/*` siguen llamando
  `createDuel`, que ahora revierte por diseño. Hay que migrarlos a `createDuelFromQueue`.
- **L11 (2026-11-17, el E2E de expiración encontró una expectativa obsoleta y una regla de producto
  que hay que decidir):** el duelo abandonado **sí** expira correctamente (estado 4, `totalEscrow` 0,
  vault sin RON), pero la aserción «reembolsado íntegro» falló: a cada jugador le faltaban 150 000
  unidades. **No es un bug**: `expireDuel` cobra la comisión de match y paga `expirationBounty` a quien
  expira, con el comentario explícito «the commission is earned at match time, not at settlement, so a
  refund never becomes a free option on the matchmaker». Aritmética verificada: pot 2 000 000 − fee
  200 000 (10 %) − bounty 100 000 = 1 700 000 → 850 000 por jugador, que es exactamente lo observado.
  La aserción se reescribió para fijar esa fórmula en vez de la obsoleta.
  **Decisión pendiente para el director:** con esta regla, un jugador inocente que espera y nunca es
  emparejado (o cuyo VRF falla) pierde fee + bounty ≈ 15 % del depósito. ¿Es el producto que queremos,
  o el jugador debería recuperar todo cuando el duelo no llega a jugarse? El código lo llama decisión;
  desde la experiencia del jugador se lee como un cargo por un servicio que no recibió.
- **L12 (2026-11-17, T6 CERRADO):** el E2E de `--expiry` pasó completo. Tramo 1: duelo 1 resuelto,
  premio 1 800 000, fee 200 000, escrow 0, invariante `sum(balances)+fees == balanceOf(vault)` = 4 000 000,
  vault sin RON antes y después. Tramo 2: duelo abandonado en bloque 57 815 096, ventana **300 bloques**
  (el arnés usa su propia config, no los 900 de Saigon), expirado por un tercero, estado 4 = EXPIRED,
  aritmética 2 000 000 − 200 000 − 100 000 → 850 000 por jugador, ambos saldos exactos, escrow 0, RON 0.
  `ALL CHECKS PASSED`.
