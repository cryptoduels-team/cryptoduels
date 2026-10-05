# Emparejamiento solo dentro del mismo tier

**Estado**: Aceptado
**Fecha**: 2026-10-05
**Supersede**: ningún ADR anterior — esta es la primera decisión formal sobre cross-tier matching.

## Contexto

El motor de matchmaking de CryptoDuels usa colas Redis de conjuntos ordenados por clave `(gameType, tierId)` (ver `apps/worker/src/matchmaking/queue.ts`). Cada fila de la cola agrupa jugadores del mismo `tierId` y `gameType`, y el pareo `tryMatch` extrae pares de la misma cola (FIFO).

El esquema de mensajes `shared/types/message.ts` definía originalmente una propiedad `crossTier` en `MatchResult` y `PlayerEntry` (documentada en JSDoc de `apps/worker/src/infra/interfaces.ts`), sugiriendo que el sistema soportaba emparejamientos entre tiers diferentes. Sin embargo, la lógica de pareo real nunca usó esa propiedad: las colas son estrictamente por `(gameType, tierId)` y `tryMatch` nunca cruza tiers.

El PR #1241 formalizó esta separación eliminando la lógica de cruce de tiers del core de matchmaking y eliminando la propiedad `crossTier` del código (cero referencias en `apps/worker/src/` y `packages/shared/src/`).

Los tiers del Vault definen montos de apuesta (amount) y fees (feeBps) — `CryptoDuelsVaultAdmin.sol` tiene un mapeo `tiers[tierId]`. Un jugador de tier bajo no debería competir contra uno de tier alto porque los premios serían desiguales y la fee structure no sería justa.

## Decisión

1. **Matchmaking exclusivo por tier**: los jugadores solo se emparejan con otros del mismo `tierId`. Las colas de Redis `(gameType, tierId)` son el único mecanismo de pareo.
2. **Eliminación de `crossTier`**: la propiedad `crossTier` de `MatchResult` y `PlayerEntry` se eliminó del código (PR #1241) y de su JSDoc. El campo ya no existe en ningún tipo.
3. **Sin fallback cross-tier**: si una cola `(gameType, tierId)` no tiene suficientes jugadores, el matchmaking espera. No se emparejan automáticamente players de tiers adyacentes.

## Consecuencias

### Positivas
- **Justicia competitiva**: jugadores del mismo tier compiten por el mismo monto con la misma fee structure. Sin cross-tier, no hay desbalance de premios ni fees injustas.
- **Simplicidad del sistema**: las colas `(gameType, tierId)` son un mecanismo único y predecible. Los jugadores saben exactamente contra quién pueden competir.
- **Invariantes preservados**: el invariant `INV-Accounting` (balance == totalEscrow) se mantiene trivialmente porque cada cola es independiente.
- **Simplificación del esquema de mensajes**: eliminar `crossTier` reduce la complejidad de `MatchResult` y `PlayerEntry`, eliminando un campo nunca usado.

### Negativas
- **Mayor tiempo de espera**: si la cola de un tier específico está vacía, los jugadores esperan más que si pudieran cross-tier. La solución es aumentar la profundidad de cola o añadir más tiers (decisión de producto, no técnica).
- **No se puede "resolver" matchmaking lento**: no hay mecanismo automático de fallback. Si un tier tiene muy baja actividad, el match queing time puede ser largo (decisión de negocio: activar/desactivar tiers, ajustar montos).

### Trade-off
Se sacrifica velocidad de emparejamiento potencial (cross-tier reduciría wait times) por equidad competitiva (mismo tier = mismo monto y fee). La equidad es un requisito de producto no negociable para un juego P2P con fondos reales.

## Alternativas consideradas

- **Cross-tier con compensación de premio**: Emparejar tiers cercanos pero ajustar el premio para el jugador de tier bajo (ej. bonus de 10%). Rechazada — añade complejidad on-chain (se necesita un campo extra en `DuelEntry`), introduce iniquidad percibida, y no resuelve el problema de base (tiers con mucha diferencia no deberían jugar juntos).
- **Cross-tier condicional**: solo cruzar tiers si la espera supera N segundos. Rechazada — la equidad competitiva es prioritaria sobre la velocidad de emparejamiento en un juego de fondos reales. La solución para alta espera es añadir más liquidity a la cola (marketing, bonos de matchmaking), no sacrificar la pureza del tier.
- **Tiers dinámicos**: agrupar tiers adyacentes cuando ambos tienen baja actividad. Rechazada — los tiers son configurados on-chain y su definición es parte del contrato (amount, feeBps). Cambiar esto requiere un upgrade de contrato y altera la estructura de fees.