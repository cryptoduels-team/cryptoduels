# Reembolso por incidencia: 15 minutos, comisión retenida y limpieza determinista de la cola

Un duelo que no puede jugarse se reembolsa a los 15 minutos pagando el jugador solo la comisión y
el VRF; ningún duelo jugado admite reembolso; y ninguna entrada de cola puede quedarse varada.

## Contexto

ADR-0021 fijó la expiración permissionless con una ventana de reembolso de 10 minutos (300 bloques a
los 2,000 s/bloque medidos en Ronin y Saigon) y su sección «Reembolso autofinanciado» decidió cobrar
la comisión de entrada y pagar un bounty de 0,10 USDC a quien ejecuta `expireDuel`, con el argumento
de que un reembolso completo convertiría el matchmaking en una opción gratuita.

Ese diseño dejó tres huecos que este ADR cierra:

1. **La cola no tenía limpieza.** Una entrada caducada solo se recuperaba si el jugador llamaba
   `leaveQueue`. Si no volvía —clave perdida, wallet abandonada— el stake quedaba escrowed para
   siempre y `totalEscrow` afirmaba una acreencia que nadie podía cobrar.
2. **Reentrar perdía el stake.** `enterQueue` trataba «entrada caducada» como «sin entrada»: cobraba
   la nueva apuesta, sobrescribía la marca y dejaba la anterior sin dueño. Era el único camino del
   sistema por el que un jugador podía perder **todo** su dinero. Detectado en la auditoría de este
   cambio, no por un test: el `Handler` de los invariantes de Foundry no tenía ni una acción de cola.
3. **Tres cifras de ventana convivían.** `ECONOMY.md` y ADR-0021 decían 10 minutos, la cadena tenía
   900 bloques (30 minutos) y el contrato sembraba 300. Ninguna era la promesa real.

Restricción medida: en Saigon `FALLBACK_MIN_AGE = 300`, `FALLBACK_REVEAL_DISTANCE = 50` y
`FALLBACK_REVEAL_WINDOW = 200`, luego la escalera de resolución alternativa necesita **550 bloques**
para poder liquidar.

## Decisión

Vamos a:

1. **Ventana de reembolso de 15 minutos** — `duelExpirationBlocks = 450`, en `initialize` (siembra de
   despliegues nuevos) y por `setDuelExpirationBlocks` en el proxy vivo.
2. **Reembolso completo de la apuesta, comisión retenida.** El jugador recupera el stake menos su
   mitad de la comisión y del bounty (85 %–97,45 % según tier). El pago del VRF no se devuelve porque
   ya lo cobró el oráculo, y la comisión se retiene por la razón de ADR-0021, que sigue vigente.
3. **Ningún reembolso sobre un duelo jugado.** `expireDuel` y `cancelDuel` exigen `ACTIVE`; un duelo
   `RESOLVED` o `CANCELLED` no tiene camino de vuelta a dinero. Se fija con test.
4. **`releaseExpiredEntry(player)` permissionless** — liquida una entrada caducada y devuelve el 100 %
   del stake, sin comisión ni bounty, porque no hubo servicio ni aleatoriedad que pagar. Es el
   mecanismo determinista que hace que el escrow deje de depender de que el jugador vuelva.
5. **Un único camino de salida del escrow sin duelo** — `_settleEntry` retira la marca y devuelve el
   stake; `leaveQueue`, `releaseExpiredEntry` y la reentrada pasan por él, así que ninguna ruta puede
   olvidar la devolución.

Dónde aplica: `contracts/contracts/CryptoDuelsVaultQueue.sol`, `CryptoDuelsVaultSkill.sol`
(siembra), `docs/product/ECONOMY.md`. No cambia el reparto 20/20/60 ni el flujo feliz.

**Precio declarado:** con 450 bloques la escalera de fallback (`announceFallback` + revelación de
200 bloques) queda inalcanzable antes de la expiración, igual que ADR-0021 ya aceptó para la ventana
mínima. Se mantiene el código dormido: borrarlo liberaría ~1,4 KB de los 1 166 bytes de margen
EIP-170 que hoy quedan, y esa decisión pertenece a un cambio propio.

## Consecuencias

- **Positiva**: elimina la única pérdida total de fondos que existía; el escrow se limpia solo aunque
  el jugador desaparezca; la ventana deja de ser un SLA de gas y pasa a ser una promesa al jugador;
  un duelo resuelto no puede volver a ser dinero por ninguna vía.
- **Negativa**: el retorno al jugador en el tier más barato baja a 85 %, porque el bounty de 0,10 es
  fijo y pesa el 10 % de un bote de 2 USDC. Un tier con bote pequeño subvenciona relativamente más al
  ejecutor que uno grande.
- **Compensación**: se acepta que el fallback quede inalcanzable con la ventana de 15 minutos. Un
  reembolso garantizado se prefiere a una victoria oportunista que exige que alguien actúe después
  del matchmaking, y el coordinador propio entrega la semilla en segundos cuando funciona.

## Alternativas consideradas

- **Ventana de 550 bloques (18,3 min)** para conservar la escalera de fallback: rechazada por ahora —
  el director fijó 15 minutos como promesa al jugador, y la escalera es una red de segundo orden
  frente a un oráculo propio ya monitorizado.
- **Borrar la escalera de fallback** para liberar bytecode: rechazada — es una decisión que merece su
  propio ADR y hoy no hay presión de tamaño (margen 1 166 bytes).
- **Devolver también la comisión**: rechazada — costaría entre 0,10 y 4,90 USDC de ingreso por duelo
  expirado y reabre la opción gratuita sobre el matchmaking que ADR-0021 descartó.
- **Bounty proporcional al bote** en vez de fijo: rechazada por ahora — mejora el tier barato sin
  coste para la plataforma, pero cambia el incentivo del ejecutor y no hay evidencia de que el fijo
  sea insuficiente.

## Referencias

- Supersede la sección «Reembolso autofinanciado» y la «Política vigente (2026-10-19)» de
  `docs/adr/0021-duel-expiration-and-permissionless-refunds.md`.
- Relacionadas: ADR-0022 (el gas y el VRF los paga el jugador), ADR-0034 (coordinador propio en
  Saigon), ADR-0036 (entrada por jugador).
- Plan y evidencia: `odd/tasks/refund-on-incident.md`.
