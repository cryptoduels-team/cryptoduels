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
