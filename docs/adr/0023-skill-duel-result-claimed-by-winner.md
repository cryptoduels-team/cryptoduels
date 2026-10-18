<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# El resultado de un skill duel lo reclama el ganador con la firma del rival

> **SUPERSEDED por [ADR-0024](0024-skill-duel-pre-authorised-attestation.md)** (2026-10-18):
> dejar el pago a la firma del perdedor incumple la regla de producto de que nada
> queda pendiente del usuario después de entrar al matchmaking. Este documento se
> conserva como historia; no se implementa.

En los duelos de habilidad (ajedrez, pong) el resultado deja de ser una
transacción del operator: lo reclama el ganador aportando la firma del rival. Si
el rival no firma, el duelo expira y ambos recuperan su entrada.

## Contexto

Hoy `resolveSkillDuel(duelId, winner, replayHash)` es `onlyRole(OPERATOR_ROLE)` y
**no verifica nada** del resultado: comprueba estado, tipo de juego y que el hash
no sea cero, y liquida al ganador indicado
(`contracts/contracts/CryptoDuelsVaultSkill.sol:178-197`). El `replayHash` es
auditoría, no prueba. Es decir, el operator decide quién gana un duelo de
habilidad y además paga el gas.

ADR-0022 prohíbe que la plataforma pague gas y reduce el operator a break-glass,
así que este camino deja de existir. Pero el problema es mayor que el coste: hoy
una sola clave decide el resultado de un duelo de habilidad. Ese es el vector de
ataque que hay que cerrar, no solo el gasto.

`GameResolver.sol` no resuelve esto: convierte un seed de VRF en ganador para los
juegos de azar. No hay verificación de reglas de ajedrez on-chain en el repo.

## Decisión

1. **Reclamación del ganador con doble firma.** El ganador envía `claimSkillResult(duelId, winner, replayHash, sigLoser)`.
   El contrato verifica una firma EIP-712 del rival sobre
   `{duelId, winner, replayHash, chainId}` y liquida. El ganador paga el gas.
2. **Sin operator en el camino.** `resolveSkillDuel` y `resolveSkillDraw` pasan a
   ser permissionless con la firma correspondiente; `OPERATOR_ROLE` deja de poder
   declarar ganadores.
3. **Plazo de escape con reembolso íntegro.** Si el rival no firma dentro de la
   ventana, cualquiera puede invocar la expiración (patrón de ADR-0021) y ambos
   recuperan su entrada sin comisión. Un griefing no da beneficio: solo devuelve
   el escrow a los dos.
4. **La verificación de las reglas sigue off-chain.** El worker calcula el
   resultado y guarda el `replayHash`; la cadena registra el acuerdo de las dos
   partes. Verificar ajedrez on-chain se pospone: es caro y no cambia el modelo
   de confianza mientras ambas partes firmen.

## Consecuencias

- **Positiva**: desaparece la autoridad que podía declarar un ganador. El
  resultado necesita el acuerdo de los dos jugadores o el reembolso.
- **Positiva**: coste cero para la plataforma, coherente con ADR-0022.
- **Negativa**: hace falta que el rival firme; la UI debe firmar
  automáticamente al terminar y avisar si no lo hizo.
- **Negativa**: un rival que abandona fuerza el reembolso en lugar de la victoria;
  el ganador no cobra por un abandono. Se acepta a cambio de no tener árbitro.
- **Compensación**: se cambia «alguien decide rápido» por «nadie decide solo».

## Alternativas consideradas

- **Verificación on-chain del replay (ajedrez)**: Rechazada por ahora — añade un
  contrato de reglas y gas proporcional a la partida; no elimina la necesidad de
  firmar cuando el resultado es un abandono.
- **Keeper pagado del bote**: Rechazada — introduce un actor nuevo con incentivos
  propios y reduce el premio del jugador.
- **Operator firma y el jugador le reembolsa**: Rechazada — vuelve a exigir
  flotante de la plataforma, que es lo que ADR-0022 elimina.
- **Firma solo del ganador con `replayHash`**: Rechazada — sin la firma del rival,
  el ganador podría declararse vencedor.

## Criterios de aceptación

- Unitario: firma válida liquida; firma de un tercero revierte; `winner` que no
  coincide con el firmante declarado revierte; replay tras expirar revierte.
- Unitario: expiración devuelve el escrow íntegro a ambos, sin comisión.
- Invariante: ningún duelo de habilidad puede liquidarse sin dos firmas o sin
  expiración; `activeDuelCount` vuelve a cero.
- E2E (Saigon): partida de ajedrez completa, firma automática del perdedor,
  cobro del ganador; segundo escenario con abandono → reembolso a ambos.

Ejecución: `pnpm --filter @cryptoduels/contracts test` y
`pnpm --filter @cryptoduels/web test:e2e:integration:saigon`.
