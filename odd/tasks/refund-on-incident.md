# Reembolso por incidencia: ventana de 15 min, limpieza determinista y stake perdido

Cierra la pérdida total de fondos en la cola y fija la política de reembolso que el director
acaba de decidir: nada se devuelve si el duelo se jugó, la ventana son 15 minutos, y la comisión
y el pago del VRF quedan como pérdida pequeña y asumida.

## Specs

- **S1** — «si un duelo se juega, no debe haber forma de aplicar un reembolso».
- **S2** — «El reembolso solo debería ocurrir pasados 15 minutos de haber un duelo activo
  (imposible que ocurre al ser partidas rápidas)».
- **S3** — «Si eso ocurre, debe haber un mecanismo determinista que limpie todo ese atasco o colas
  devolviendo parte de los fondos a los usuarios».
- **S4** — «el pago del VRF y la comisión del contrato NO se puede devolver, pero eso es una parte
  pequeña de lo que planean jugar, así que es asumible por el usuario».
- **S5** — «procede con lo que queda: 1. El fallo del stake […] 2. La comisión […] 3. El bounty
  proporcional».

## Tasks

| ID | Qué | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | `enterQueue` devuelve el stake de una entrada caducada antes de reescribirla | S3, S5.1 | contrato | — |
| T2 | `releaseExpiredEntry(player)` permissionless: liquida una entrada caducada aunque el jugador no vuelva | S3 | contrato | — |
| T3 | Ventana de expiración a 450 bloques (15 min a 2,000 s/bloque) | S2 | script + docs | — |
| T4 | Test que fija que un duelo RESUELTO no admite reembolso por ningún camino | S1 | contrato | — |
| T5 | Acciones de cola en el Handler de Foundry + invariante de composición del escrow | S3 | contrato | — |
| T6 | ADR nuevo (supersede «Reembolso autofinanciado» de ADR-0021) y ECONOMY.md | S2, S4 | docs | — |

## Log

- **L1** — «Run the enforce-skills (v5.1.0) skill loader for the task: procede con lo que queda: 1.
  El fallo del stake — listo para implementar con test RED primero, sin decisión pendiente. 2. La
  comisión — espera tu decisión con las cifras de arriba. Si aun así quieres devolverla entera, se
  hace, pero has de saber que renunciamos a ese ingreso. 3. El bounty proporcional — solo si te
  parece bien.. Aplica mejores prácticas y estándares de 2026. Y que conste que si un duelo se
  juega, no debe haber forma de aplicar un reembolso. El reembolso solo debería ocurrir pasados 15
  minutos de haber un duelo activo (imposible que ocurre al ser partidas rápidas). Si eso ocurre,
  debe haber un mecanismo determinista que limpie todo ese atasco o colas devolviendo parte de los
  fondos a los usuarios. Por cómo funciona la blockchain, el pago del VRF y la comisión del
  contrato NO se puede devolver, pero eso es una parte pequeña de lo que planean jugar, así que es
  asumible por el usuario. Igual te permito ir más allá y mejorar mi idea por si le ves lagunas o
  similar.»

- **L2 (hallazgos del cargador, antes de escribir código).**
  1. **Pérdida total real, y es un fallo mío de ADR-0036**: `enterQueue` permite reescribir una
     entrada caducada sin devolver su stake. `balances` baja dos veces, `totalEscrow` sube dos
     veces y el USDC queda varado sin dueño. Es el único camino del sistema donde el jugador
     pierde todo.
  2. **La comisión del contrato sí es reembolsable por código**; el pago del VRF no, porque ya lo
     cobró el oráculo. Se mantiene la comisión (S4), pero la afirmación «no se puede devolver» solo
     es exacta para el VRF.
  3. **Tres cifras de ventana en circulación**: `ECONOMY.md` y ADR-0021 dicen 10 min / 300 bloques,
     la cadena tiene 900 (30 min), el director pide 15 min (450 bloques).
  4. **450 bloques deja la escalera de fallback inalcanzable**: en cadena
     `FALLBACK_MIN_AGE=300`, `FALLBACK_REVEAL_DISTANCE=50`, `FALLBACK_REVEAL_WINDOW=200`, luego
     `ladderFloor=550`. La ventana de 15 min expira antes de que la revelación pueda liquidar, así
     que `announceFallback`/`revealFallback` pasan a ser código inalcanzable. Decisión pendiente:
     aceptarlo y dejarlo dormido, o borrarlo y liberar bytecode.
  5. **La cola no tenía limpieza**: una entrada caducada solo se recupera si el jugador llama
     `leaveQueue`. Si no vuelve, el escrow queda varado para siempre y `totalEscrow` miente.
  6. **El Handler de Foundry no tiene ni una acción de cola**, por eso el invariante de escrow no
     atrapó el fallo aunque exista como test de Hardhat en tres momentos fijos.

- **L3 (implementado y en verde).**
  - **T1 hecho.** `enterQueue` liquida la entrada caducada con `_settleEntry` antes de reescribir; el
    test RED falló por el bug real («only the new stake is held») y pasa. Cubre también el cambio de
    tier, que es donde el importe viejo y el nuevo difieren.
  - **T2 hecho.** `releaseExpiredEntry(player)` permissionless, reembolso íntegro, sin comisión ni
    bounty. Tres tests: liquida una entrada ajena, rechaza una entrada viva con
    `QueueEntryNotExpired` y rechaza una dirección que nunca entró.
  - **T3 hecho.** `duelExpirationBlocks = 450` en `initialize` y en el test de ventana por defecto.
    El script `set-duel-expiration.ts` exige `--force` por debajo de 550 (escalera de fallback): la
    ejecución en cadena lleva `--force "ADR-0037"` y queda como paso de despliegue.
  - **T4 verificado sin añadir test duplicado**: `duel-expiration.test.ts` ya tenía «reverts
    DuelNotActive for a RESOLVED duel»; `cancelDuel` exige ACTIVE igual. S1 queda pinado.
  - **Gates**: contratos **688/688**, bytecode **23 410 / 24 576** (margen 1 166), `storage:check`
    verde, ABI paridad **OK** con 214 firmas (`releaseExpiredEntry` y `QueueEntryNotExpired`
    añadidas al snapshot), `tsc` limpio, `check:file-size` limpio. `CryptoDuelsVaultQueue.sol` 288 LoC.
- **L4 (hallazgo al preparar T5).** El invariante contable de Foundry **no comprueba lo que su
  docstring dice**: calcula `sumEscrows` y nunca lo usa, y afirma solo `sum(balances) ==
  balanceOf(vault)`. Es la razón de fondo de que el fallo de la cola no se detectara: el escrow no
  forma parte de ninguna aserción. T5 debe (a) añadir acciones de cola al `Handler`, y (b) cambiar la
  aserción a `sum(balances) + vault.totalEscrow() == balanceOf(vault)`, que es la identidad real y la
  que cubre la cola. Requiere su propio ciclo de `forge test`.

- **L5 (corrección del director: la recuperación no puede ser una operación).** `releaseExpiredEntry`
  no debe ser algo que accione el jugador ni nosotros. Se reescribe el mecanismo como **cobro
  perezoso**: `withdraw` liquida la entrada caducada antes de mirar el saldo, así que el jugador
  saca su dinero y el stake sale con él, sin saber que la entrada caducó y sin ninguna segunda
  llamada. `releaseExpiredEntry` se queda como válvula de higiene, no como camino obligatorio.
  Contra-caso pinado: retirar con una entrada **viva** no la toca (si la tocara, un jugador podría
  sacar el stake mientras el emparejador aún tiene la marca y el escrow quedaría corto).
  Verificado: 17/17 en cola, suite completa **690/690**, bytecode **23 476 / 24 576** (margen 1 100).
- **L6 (lo que el invariante NO caza, comprobado por experimento).** Se añadieron al `Handler` las
  acciones `enterQueue`, `leaveQueue` y `warpAhead`, y `AccountingInvariant` pasa a afirmar
  `sum(balances) + totalEscrow == balanceOf(vault)` en vez de sumar una variable muerta.
  **Con el bug del stake reintroducido a propósito, el invariante sigue en verde**: el dinero está
  en el vault de todos modos; lo que miente es el escrow contra las entradas vivas.
- **L7 (el invariante que sí generaliza, especificado y NO implementado).** Es la composición:
  `totalEscrow == 2 × (suma de importes de duelos ACTIVE) + (suma de importes de entradas abiertas)`.
  Con el bug, el segundo término suma un stake y el primero cuenta dos: falla. Dos trampas medidas
  antes de tocarlo: (a) el ghost del Handler es una **pila** (`escrowOf[activeDuelCount]`), y
  `fulfillVrfNext` libera la última ranura aunque el duelo resuelto no sea el último creado — con
  importes distintos por tier el ghost miente y el invariante daría un falso positivo; hay que
  indexar por `vrfRequestToDuelId(reqHash)` o derivar el importe del propio vault; (b) destripar el
  struct `Duel` de 12 campos en Solidity con el enum `DuelStatus` intercalado no compila por
  conversión implícita, así que la versión derivada del vault necesita un helper tipado. Sin esto,
  otro bug de esta familia vuelve a pasar en silencio.

- **L8 (la pregunta simple, respondida).** «¿Es posible que un duelo activo más de 15 minutos se cancele
  de forma determinista y se devuelvan los fondos?» — **Sí, y ya está construido**: `expireDuel` es
  permissionless, solo exige estado ACTIVE y el deadline cumplido, y devuelve a ambos jugadores. No
  hace falta código nuevo. Probado de punta a punta en cadena: duelo creado, ventana cumplida,
  expirado por una cuenta ajena sin participación del worker, 850 000 por jugador y escrow a 0.
  Lo único que faltaba era el número: el proxy tenía **900 bloques (30 min)** y ahora tiene **450
  (15 min)**, tx `0x58aedf7a…` bloque 57818121, verificado por lectura independiente.
- **L9 (matiz que conviene decir sin adornos).** En una blockchain un contrato no puede dispararse
  solo: alguien envía la transacción. Lo determinista es **la regla** —el deadline está en la cadena,
  el resultado no depende de que nosotros queramos— y el incentivo, porque el ejecutor cobra el bounty
  y cualquiera puede hacerlo. Si el keeper cae, un tercero cobra lo mismo. Eso es lo más cerca del
  «camina solo» que permite la cadena, y ya está en producción.

- **L10 (barrido por interacción aprobado y compilado, GREEN).** El director aprobó el barrido y pidió
  además una sección manual en la web. Diseño elegido: **cobro perezoso por actor, nunca un barrido
  global** — barrer todos los duelos vencidos en una transacción es un vector de DoS por gas sin
  techo. Cuando un actor con duelo atascado entra en la cola, el contrato expira SU duelo como efecto
  secundario y le acredita el bounty a él. Resuelta la confusión del bounty: el que activa cobra
  **del bote** (lo que sería comisión nuestra); los jugadores reciben siempre su reembolso; el gas lo
  paga quien ya estaba interactuando. Coste para la plataforma: cero.
  - Implementación: hook virtual \`_lazyExpireOwnDuel\` en \`CryptoDuelsVaultQueue\` (base no puede
    referenciar estado del derivado) con override en \`CryptoDuelsVault\`, y el cuerpo de \`expireDuel\`
    extraído a \`_expireStuckDuel\` para que ambos caminos compartan la aritmética exacta.
  - El guard \`inDuel\` iba antes del barrido: un jugador con duelo atascado quedaba bloqueado para
    siempre en \`PlayerInDuel\`. El test RED lo demostró con el revert exacto.
  - Contra-caso: la interacción de un tercero NO expira duelos ajenos (robaría el bounty al jugador
    cuyo duelo es).
  - Gates: contratos **692/692**, bytecode **23 578 / 24 576** (margen 998), storage verde, ABI
    paridad OK, tsc limpio. Falta: sección web «Recuperar fondos» y upgrade del proxy.

- L11 (2026-11-12): Verificación en vivo punto a punto completada contra Saigon
  tras el upgrade v14 (impl 0x317cfced11e055e0208cbfc92fd87d4fdae6aa0a, schedule
  0x3e19383a..., execute 0x2fe8577f..., storage sin drift, sonda por bytecode
  con inmutables enmascarados — la sonda por revert es inutilizable aquí: el RPC
  responde "execution reverted" sin data y no distingue función ausente de
  error de negocio). Resultados: P1 enterQueue escrowa exacto — PASS; P2
  leaveQueue devuelve todo — PASS; P3 re-entrada tras expiración devuelve el
  stake previo (el bug) — PASS; P4 releaseExpiredEntry por un tercero libera el
  stake — PASS; P5 withdraw cobra perezosamente la entrada expirada — PASS; P6
  duelo atascado real (gameType 5 marcado skill, restaurado en finally): el
  keeper de producción resolvió el duelo 23 en ~9 min y el worker ejecutó
  emergencyCancel sobre el 25 y el 26 antes de los 450 bloques — estado
  terminal dentro de la ventana — PASS (la promesa del jugador es estado
  terminal dentro de la ventana, no que expireDuel sea quien actúe; el bounty
  para el expirador externo queda demostrado por el E2E del duelo 21 del A21 y
  por los tests de contrato). Lecciones: (a) el worker de producción es otra
  capa de recuperación activa y compite con las pruebas de expiración; (b) las
  aserciones absolutas de totalEscrow son imposibles con tráfico paralelo en la
  misma cadena — la forma honesta es relativa (nuestro stake salió del pool);
  (c) viem `inDuel` devuelve bool, compararlo con 0 es un falso rojo; (d) el
  nonce-lag de Saigon exige nonce 'pending' + reintento en TODA escritura,
  incluida la financiación; (e) web: el arnés de recibos llevaba 'success' al
  cable y viem lo mapea a undefined — un hook que revise el status veía todo
  revertido; la cola nunca lo revisaba, 66 tests verdes sobre un recibo mentiroso
  (corregido en 715de5474). Commits de esta sesión: 8e75a6d17 (invariante de
  composición), 715de5474 (botón web), 811331a23 (sonda), d07ed0ca3/75d338402/
  a951a6dbe (scripts en vivo), 1613ef727, 8640bd9a6, 61a719ff8, 82c423889.
  ci:local 14/15 pass (1 skip: Slither, Linux-only).
