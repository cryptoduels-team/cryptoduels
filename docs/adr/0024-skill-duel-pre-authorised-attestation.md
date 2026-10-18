<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# El skill duel se liquida con una atestación pre-autorizada, sin firmas después de empezar

Todo lo que un duelo necesita para pagarse se firma o se deposita **antes** de
entrar al matchmaking. Desde ese momento nadie tiene que firmar nada: la
liquidación la puede enviar cualquiera con una atestación del árbitro que ambos
jugadores aceptaron al entrar.

Supersede a ADR-0023.

## Contexto

ADR-0023 hacía que el ganador reclamara el premio aportando la firma del rival
después de la partida. El director lo rechazó por una regla de producto: **una
vez que empieza el matchmaking no se puede dejar nada pendiente de la voluntad
del usuario**. Si el perdedor no firma, el ganador pierde el premio y el tramposo
no paga nada por bloquear. Un sistema de dinero no puede depender de la
colaboración del que acaba de perder.

Estado del código: `resolveSkillDuel(duelId, winner, replayHash)` es
`onlyRole(OPERATOR_ROLE)` y **no verifica el resultado** — solo comprueba estado,
tipo de juego y que el hash no sea cero
(`contracts/contracts/CryptoDuelsVaultSkill.sol:178-197`). Es decir, hoy hay un
árbitro de facto que además paga el gas. Lo que cambia no es la existencia de un
árbitro: es cuándo se acepta, quién paga y quién puede enviar la transacción.

## Decisión

1. **La autoridad del resultado se acepta al entrar.** El intent de duelo nombra
   al árbitro de skill duels y la unión al intent es la aceptación. En los juegos
   de azar no hay árbitro: el callback de VRF resuelve solo.
2. **El árbitro firma off-chain, gratis.** El worker firma una atestación
   EIP-712 sobre `{duelId, winner, replayHash}`. Firmar no cuesta gas y no mueve
   fondos de la plataforma (ADR-0022).
3. **La liquidación es permissionless.** `settleSkillDuel(duelId, winner, replayHash, attestation)`
   verifica la firma del árbitro y liquida con el mismo camino de dinero que
   `resolveSkillDuel`. La puede enviar el ganador, su cliente, o cualquier
   tercero con incentivo. Nadie firma nada después de la partida.
4. **El plazo de escape solo cubre el caso «no hay resultado»**, no «no me gusta
   el resultado». Si la partida nunca llegó a producir resultado (worker caído,
   rival que abandona antes de jugar), el duelo expira y ambos recuperan su
   entrada. Una vez existe atestación, la expiración no puede adelantarse a ella.
5. **La clave del árbitro no custodia fondos.** Puede declarar un ganador (con
   atestación auditable y `replayHash` publicado) pero no puede mover dinero a
   una dirección arbitraria: solo puede liquidar al `player1` o `player2` del
   duelo.
6. **El árbitro es un rol, no una constante.** La firma se valida contra
   `OPERATOR_ROLE` mediante AccessControl, así que rotar la clave no exige
   upgrade ni storage nuevo. Implementado en `settleSkillDuel` (commit
   `7cc56acf`). Queda como endurecimiento pendiente separar la clave de
   atestación de la de break-glass en un rol propio (`ATTESTOR_ROLE`), que no
   necesita storage adicional porque AccessControl ya mantiene el mapping de
   roles: la clave que firma resultados no debería ser la misma que puede
   cancelar duelos.

## Consecuencias

- **Positiva**: en el camino feliz nadie firma después de entrar; el pago no
  depende del perdedor.
- **Positiva**: coste cero para la plataforma: la firma del árbitro es off-chain y
  el gas lo paga quien envía la liquidación.
- **Negativa**: el árbitro puede mentir. Mitigación por capas: clave en KMS/HSM,
  `replayHash` público para auditar la partida, límite estructural (solo puede
  pagar a uno de los dos jugadores) y pausa de emergencia.
- **Negativa**: una firma comprometida permite declarar ganadores falsos. Es el
  riesgo residual que se elimina con verificación on-chain del replay (abajo).
- **Compensación**: se acepta un árbitro con autoridad acotada y auditable a
  cambio de que ningún resultado quede bloqueado por el perdedor.

## Alternativas consideradas

- **Firma del perdedor después de la partida (ADR-0023)**: Rechazada — deja el
  pago a merced del que pierde.
- **Verificación on-chain del replay (ajedrez/pong)**: Opción futura — elimina al
  árbitro por completo, pero exige un motor de reglas en Solidity (o una prueba
  compacta) y gas proporcional a la partida. Se reevalúa tras el lanzamiento.
- **Liquidación optimista con disputa**: Opción futura — el ganador envía el
  resultado con un bono y el perdedor puede disputar en una ventana; sin disputa,
  cobra el ganador. No exige acción de nadie en el camino feliz, pero añade una
  ventana de tiempo y economía de bonos. Es el paso intermedio natural hacia la
  verificación on-chain.
- **Árbitro por duelo elegido por los jugadores**: Rechazada para el lanzamiento —
  añade una negociación antes de jugar y storage por duelo; la aceptación del
  árbitro global ya queda registrada al unirse.

## Criterios de aceptación

- Unitario: atestación válida liquida con el mismo reparto que el camino del
  operator; evento emitido con `replayHash`.
- Unitario: firma de una clave distinta del árbitro revierte; `winner` manipulado
  revierte; `replayHash` manipulado revierte; dominio incorrecto (chainId o
  `verifyingContract`) revierte.
- Unitario: segunda liquidación del mismo duelo revierte (no replay).
- Unitario: la expiración no puede ejecutarse sobre un duelo con atestación
  válida ya presentada; y sí sobre uno sin resultado.
- Unitario: el árbitro no puede liquidar a una dirección que no sea `player1` o
  `player2` (por construcción de `winner`, se prueba explícitamente).
- E2E (Saigon): partida de ajedrez completa → el cliente del ganador envía la
  liquidación sin intervención del perdedor → el premio se acredita.

Ejecución: `pnpm --filter @cryptoduels/contracts test` y
`pnpm --filter @cryptoduels/web test:e2e:integration:saigon`.
