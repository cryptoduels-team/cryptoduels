# Expiración on-chain de duelos y refunds permissionless

> Superseded by ADR-0037 (ventana de 15 minutos, comisión retenida y limpieza determinista de la cola).

**Estado**: Propuesto
**Fecha**: 2026-11-26
**Origen**: feature `odd/tasks/rea-platform-study.md` — convergencia de tres
fuentes externas (PoolTogether V5, quip.gg, Nakama) con el estado actual del
vault. Evidencia del estudio en `odd/rea-intelligence/` (local).

## Contexto

El ciclo de duelo actual es `DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED }`
(`contracts/CryptoDuelsVaultAdmin.sol`). La resolución de un duelo ACTIVE
depende del worker/operator: VRF callback (juegos instantáneos, ver
ADR-0016/ADR-0017) o resolución arbitral (skill). Si el operator cae o el
callback nunca llega, el duelo queda en ACTIVE sin deadline on-chain; los
fondos solo salen por los paths existentes:

- `cancelDuel()` (usuario-por-usuario, tras `CANCEL_DELAY` 300 bloques —
  runbook `docs/runbooks/vrf-callback-stuck.md`).
- `emergencyCancel()` (admin, pendiente de multisig — checklist D3).
- `withdraw()` funciona sin worker (checklist D2, DONE).

El runbook de mass cancel (`docs/runbooks/mass-cancel.md`) cubre el incidente
sistémico, pero todos los paths comparten la misma debilidad estructural:
**la recuperación de fondos requiere que alguien sepa que debe actuar y pueda
pagar gas**, y ningún mecanismo on-chain garantiza que un duelo no quede
eternamente en ACTIVE.

Tres plataformas en producción resuelven el mismo problema con el mismo
patrón, desde tres ángulos:

- **PoolTogether V5**: el draw tiene ciclo `Open→Closed→Awarded→Finalized`;
  tras `Finalized` nadie reclama, y las subastas de RNG deben completarse en
  la primera mitad del draw siguiente — el tiempo restante para reclamaciones
  está garantizado por diseño, no por disciplina operacional.
- **quip.gg**: refunds *permissionless* una vez expira la ventana de depósito —
  "los fondos jamás pueden quedar atados a la ausencia del operador"; y un
  resultado disputado nunca paga (se anula y se devuelve).
- **Nakama**: los matches vacíos mueren por idle ticks — la expiración es
  parte del ciclo de vida, no un incidente.

## Decisión

Vamos a extender el ciclo de vida del duelo con **expiración on-chain y
refunds permissionless**:

1. Nuevo estado terminal `EXPIRED` en `DuelStatus`: un duelo ACTIVE cuyo
   `createdBlock` excede un deadline determinístico (en bloques, como el
   `CANCEL_DELAY` existente) puede ser marcado `EXPIRED` por **cualquiera**,
   y el marcado dispara el refund completo de ambos jugadores — sin rol,
   sin worker, sin multisig.
2. Los refunds post-expiración son permissionless con la misma regla de
   contabilidad plana actual (`2×wager` íntegro de vuelta, sin fee: la fee
   solo se cobra en resolución con resultado).
3. El deadline se fija por tier/config en `TierConfig` con acotación
   `MAX_*` ya usada en el vault, y su valor debe garantizar holgura respecto
   al tiempo máximo del callback VRF (el runbook actual da 300 bloques como
   referencia empírica).
4. `resolveDuel` gana la carrera contra la expiración: si el operator resuelve
   antes del deadline, el duelo nunca entra en `EXPIRED`; la expiración es el
   fallback, no un camino de negocio normal.

Dónde aplica: `CryptoDuelsVaultAdmin.sol` (estado y transiciones),
`CryptoDuelsVault.sol` (refund), invariante nuevo en
`contracts/test/invariants/` ("todo duelo no-EXPIRED es resoluble o
cancelable por cualquiera tras su deadline"). No aplica a duelos ya resueltos
ni cambia el flujo feliz.

Afecta a los items D1/D2/D4 del checklist
`docs/product/PRE-MAINNET-CHECKLIST.md`: D2 se refuerza (refund sin worker
pasa de `withdraw()` a cualquier duelo atascado), D4 obtiene el mecanismo
que le falta (el runbook "VRF caído > 1h" pasa de procedimiento manual a
propiedad on-chain).

## Política vigente (2026-10-19)

El SLA que ve el jugador es de **10 minutos**: 300 bloques a los 2.000 s/bloque
medidos en Ronin y Saigon. Antes de esta decisión la ventana era de 7.200 bloques
(~4 h), heredada del presupuesto de timeout del VRF y no de una promesa al
jugador.

Consecuencia aceptada: la escalera de fallback (anuncio 300 + revelación 200 =
~800 bloques) ya no puede completarse antes de la expiración cuando la ventana
está en el mínimo. Es intencional — un reembolso garantizado vale más que una
victoria oportunista que depende de que alguien actúe después del matchmaking.
Un operador que quiera el fallback operativo debe subir la ventana a >= 900.
[Errata 2026-11-21, security-audit run-2: the "anuncio 300 + revelación 200 = ~800 bloques"
arithmetic added `FALLBACK_REVEAL_WINDOW = 200` — a re-announce guard, not an execution delay —
to the ladder as if it delayed execution. The ladder actually settles at ≈ 351 blocks
(announce at `createdBlock + 300`, reveal at `+ 50`, execution at `+ 1`), well inside a
450-block window, so the corrected arithmetic makes the ">= 900" recommendation unnecessary
above; the historical recommendation text is kept as recorded. Pinned by
`contracts/test/fallback-ladder-timing.test.ts`; see also ADR-0037's errata.]

El mínimo de `setDuelExpirationBlocks` baja de 900 a 300 en el mismo cambio; el
techo de 30 días no cambia.

## Reembolso autofinanciado (2026-10-19)

La expiración original devolvía el 100 % y la plataforma pagaba el gas del
reembolso. Ninguna de las dos cosas se sostiene: pagar por duelos colgados es un
coste que crece con el fallo del oráculo, y un reembolso completo convierte el
matchmaking en una opción gratuita (si el duelo no me conviene, espero 10
minutos y recupero todo).

Ahora el reembolso descuenta la comisión de entrada ya comprometida y paga un
**bounty** de 0,10 USDC (máximo 0,5) a quien ejecuta `expireDuel`. El bounty sale
del bote escrowed, no de la tesorería: el reembolso cubre su propio gas y
cualquier tercero —o el keeper del worker— cobra lo mismo por hacerlo. En tier 1
el jugador recupera entre el 85 % (Nano: 0,85 de 1,00, comision del 10 % — el maximo que permite `MAX_FEE_BPS`) y el 97,45 % (Champion), segun lo que pese un bounty fijo sobre el bote.

El bounty se topa a la mitad de lo que queda tras la comisión, de modo que una
configuración extrema no puede vaciar el reembolso; y los wei impares van al
ejecutor para que no quede polvo atrapado.

## Consecuencias

- **Positiva**: elimina la clase "duelo colgado por operator ausente" — los
  fondos dejan de depender de la disponibilidad del worker; reduce la presión
  del runbook de mass cancel a un caso de emergencia real; garantía on-chain
  auditable de que ningún stake queda atrapado; superficie de confianza
  menor para el usuario (argumento de producto, igual que quip.gg).
- **Negativa**: un estado terminal más que auditar (storage layout del struct
  `Duel` ya congelado por ADR de fields alignment — requiere sentinel test
  actualizado); la expiración automática puede competir con una resolución
  válida que llegue tarde, hence la regla (4) y el deadline holgado deben
  estar bien elegidos; más gas en `createDuel` (escribir deadline) — marginal.
- **Compensación**: se acepta que un duelo con resolución válida pero
  extraordinariamente retrasada termine en refund en lugar de pago — es el
  mismo trade-off de quip.gg (contested ⇒ void + refund) y de PoolTogether
  (ventana Finalized), y el precio razonable de no retener fondos a cambio
  de un caso borde improbable.

## Alternativas consideradas

- **Depender solo de los runbooks actuales** (`cancelDuel` por usuario +
  `emergencyCancel`): rechazada — requiere que los usuarios sepan y paguen gas
  por duelos individuales, y deja D4 en PENDING; el modo de fallo del operator
  multiplica el trabajo manual exactamente cuando hay menos capacidad de
  operar (incidente).
- **Keeper/relay de terceros (Chainlink Automation u ops propio)**: rechazada
  por ahora — añade dependencia y coste recurrente para resolver lo que un
  patrón permissionless resuelve sin infraestructura; revisable si aparecen
  transiciones temporizadas más complejas (subastas de incentivo de
  PoolTogether, patrón 4 del estudio).
- **Modificación de estado por timestamp del propio worker vía proxy upgrade**
  sin estado `EXPIRED`: rechazada — recicla la dependencia del operator que
  este cambio precisamente elimina; un refund permissionless solo es tal si
  no pasa por ningún actor privilegiado.

## Referencias

- Estudio: `odd/rea-intelligence/duel-lifecycle/pooltogether-v5.md`,
  `odd/rea-intelligence/duel-payments/quipgg-settlement.md`,
  `odd/rea-intelligence/matchmaking/nakama-benchmark.md` (local, gitignored).
- Relacionadas: ADR-0016 (retiro del path de semilla operatoria — la única
  fuente de aleatoriedad es el coordinator), ADR-0017 (VRF cutover),
  ADR-0014 (same-tier matching — deadline por tier).
