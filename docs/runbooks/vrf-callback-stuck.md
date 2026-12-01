# Runbook: callback VRF atascado

> **Clase: R (recetario)**

> **Premisa corregida (ADR-0033, 2026-11-12).** Un duelo de azar ya no depende de que el
> oráculo conteste: la escalera tiene dueño único (el reaper) y el respaldo blockhash se
> anuncia a los `FALLBACK_MIN_AGE` bloques y se ejecuta a los `+FALLBACK_REVEAL_DISTANCE`.
> La expiración abre **después** (`duelExpirationBlocks`, 900 en Saigon), así que el
> reembolso dejó de competir con la liquidación. Si un duelo queda ACTIVE sin resolver,
> el sospechoso ya no es solo el oráculo: revisa primero si la escalera corrió
> (`docs/runbooks/vrf-forensics.md`). El worker se niega a arrancar si los tiempos están
> invertidos (`FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE >= duelExpirationBlocks`).
>
> **Premisa corregida (2026-11-01).** Este runbook describe un callback VRF. El callback existe, pero
> **no se llama como en el patrón de Chainlink**: es `_fulfillRandomSeed(reqHash, randomSeed)`
> (`CryptoDuelsVault.sol:317`), heredado del consumidor VRF del vendor. Buscar
> `rawFulfillRandomWords`/`fulfillRandomWords` no encuentra nada y lleva a concluir que no hay
> callback: es un falso negativo por nombre. La resolución llega como evento que indexa el worker, y la vía permissionless
> es el par `announceFallback`/`executeFallback` del reaper (`duel-reaper-fallback.ts`), que emite
> `DuelResolvedByFallback(duelId, seed)`. Los pasos de abajo siguen siendo válidos para el
> **camino del azar**. Lo que cambió: en un duelo de **habilidad** el callback no resuelve, solo
> guarda el seed (`drawSeedStored` + `DuelSeedStored`) para poder desempatar, de modo que un
> callback atascado ahí no bloquea el resultado — lo bloquea la falta de atestación del operador.

Severidad: SEV2 (duelos bloqueados más allá del SLA de equidad); SEV1 si es
sistémico (oráculo completamente caído) porque los fondos de los jugadores están
en escrow hasta la cancelación.
Audiencia: guardia. Las vías de cancelación son seguras por diseño: los callbacks
tardíos tras una cancelación son no-ops silenciosos (`INV-VRFIdempotency`,
`docs/product/SECURITY.md`).

## La ventana de reembolso: por qué son 30 minutos y no 15

El contrato abre el reembolso a los **900 bloques** (`duelExpirationBlocks`), y Saigon produce
**exactamente 2,000 s por bloque** (medido 2026-11-16 sobre 1000 bloques): 900 × 2 s = **30 minutos**.
No son 15, y no se pueden bajar a 15 sin romper la escalera.

La aritmética, que `contracts/scripts/set-duel-expiration.ts` imprime y hace cumplir:



Por debajo de **550 bloques (18,3 min)** el fallback se anuncia pero su ventana de reveal se
solapa con el reembolso: el duelo reembolsaría en vez de resolverse, cobrando la comisión a los dos
jugadores por un duelo que nunca se jugó. Eso es exactamente el defecto que ADR-0033 corrigió
(el duelo 10 de Saigon expiró con cero `FallbackAnnounced`). El script se niega a escribir 450 sin
`--force` y su mensaje dice por qué.

**Margen actual**: la escalera resuelve a los 300 bloques (10 min) y el reembolso abre a los 900
(30 min): 20 minutos de margen para que la resolución llegue antes que la devolución. Si se quiere
reducir a 18,3 min se gana 11,7 min de margen y se mantiene la garantía; por debajo de eso, no.

## Síntoma

Un duelo activo solicitó una semilla aleatoria pero no hubo evento `DuelResolved`
dentro de ~5-10 min. Los bloques de Ronin L2 son de ~2s, por lo que el
`CANCEL_DELAY` del contrato de 300 bloques ≈ 10 minutos (SECURITY.md §"VRF no responde").

## Detección

1. On-chain: duelos con `status == ACTIVE` cuyo `createdBlock + 300 <
   block.number`. El escaneo de recuperación del worker
   (`matchmaking/bot-recovery.ts`) ya los expone para duelos de bots; los duelos
   de jugadores reales dependen de que los jugadores llamen a `cancelDuel()`.
2. Spike de gas RPC: el modelo de precio de cumplimiento es
   `gasPriceToFulfill = block.basefee + vault.vrfGasPriceOffset()`
   (offset por defecto de 30 gwei — `duels/vrf-fee-estimator.ts`,
   `docs/constitutions/INFRA-CONSTITUTION.md` invariantes de gas en Ronin). Un salto de basefee por encima
   del precio de gas financiado estanca el cumplimiento.
3. Logs del worker: `vrf_request` sin `vrf_fulfill` coincidente tras el retraso.
   Historial (Axiom, 30 días):
   ```aplu
   ['cryptoduels-worker']
   | where attributes.action in ("vrf_request", "vrf_fulfill")
   | order by _time desc
   ```

## Diagnóstico (ordenado)

1. Verificar la basefee de Ronin frente al fee que el request financió
   (la estimación de `vrf-fee-estimator.ts` se registra en el momento de la
   solicitud).
2. Verificar la vitalidad del coordinador VRF (página de Chainlink para Ronin VRF).
3. Contar duelos afectados: un duelo → problema probable por request; muchos →
   problema de gas o del oráculo.

## Mitigación

**Caso A — subfinanciamiento de precio de gas (el más común):**
1. El propietario (multisignatura) eleva `vrfGasPriceOffset` en la bóveda para que
   las nuevas solicitudes lleven un piso más alto. Ajustable — no se requiere
   actualización.
2. Solicitaciones atascadas existentes: esperar a que la basefee baje por debajo
   del precio de gas financiado, o proceder al Caso B.

**Caso B — las solicitudes no se cumplirán:**
1. Auto-gestión de jugadores: tras `CANCEL_DELAY` cada jugador puede llamar a
   `cancelDuel(duelId)` — reembolsa ambos depósitos, libera `inDuel`. Anunciar
   esto en el canal de estado: es la vía preferida (no se requiere confianza).
2. Asistido por operador: para duelos que el worker rastrea, ejecutar la vía de
   recuperación (`bot-recovery.ts` cancela en el lado del operador tras el delay).
3. Sistémico: `emergencyCancel(duelId)` (OPERATOR_ROLE) por duelo — se usa cuando
   los jugadores están inactivos/bots; requiere el wallet del operador saludable
   (ver `operator-wallet-down.md` primero si el gas está muerto en todas partes).

**Caso C — caída del oráculo:**
1. `pause()` la bóveda (bloquea `createDuel`/`deposit`; `withdraw` y
   `cancelDuel` NUNCA se pausan — SECURITY.md §"Alcance de pause()").
2. Dejar que los duelos inflight envejecen hasta la elegibilidad de cancelación;
   los jugadores salen normalmente.
3. Despausar solo tras confirmar una solicitud cumplida de prueba en Saigon.

## Verificación tras la corrección

- Un duelo fresco alcanza `DuelResolved` end-to-end (create → request →
  fulfill → notify).
- Ningún duelo queda `ACTIVE` más allá de `CANCEL_DELAY` sin una decisión de
  cancelación.
- Si hubo cancelaciones: verificación puntual de `INV-Accounting` —
  `sum(balances) + sum(activeEscrows) + sum(accumulatedFees) ==
  USDC.balanceOf(vault)` mediante lectura pública de `CryptoDuelsVault`.

## Escalación

Propietario multisignatura para el ajuste de `vrfGasPriceOffset` o `pause()`.
Postmortem si algún duelo fue cancelado (evento de equidad para el jugador) —
`postmortem-template.md`.

- Última prueba: 2026-08-31 (tabletop contra duelos de Saigon). Cadencia de
  tabletop: **mensual pre-mainnet**, trimestral post-mainnet
  (`docs/runbooks/README.md`).