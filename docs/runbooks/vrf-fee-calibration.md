# Calibrar `vrfFeeFallback` (lo que el jugador paga por el azar)

> **Clase: R (recetario)**
>
> **Qué es.** Cómo se mide lo que cuesta de verdad un cumplimiento de VRF, cómo se elige la cuota
> que se le pide al jugador, y cómo se aplica sin riesgo.
>
> Medido el 2026-11-16 sobre Saigon con el coordinador propio
> (`0x9970…d144b`, ADR-0034) y cuatro cumplimientos reales.

## La mecánica primero (esto decide el riesgo)

`VRFCoordinator.fulfillRandomness` (`contracts/contracts/VRFCoordinator.sol:130-140`):

```
paymentAmount = min(gasUsed × request.gasPrice, request.paidFee)
refundAmount  = request.paidFee − paymentAmount
```

Dos consecuencias, y son las que permiten cambiar el valor sin miedo:

1. **El jugador nunca paga de más**: el sobrante se le devuelve en la misma transacción, a
   `refundAddress`. La cuota es una **reserva**, no un cobro.
2. **El keeper nunca cobra de más**: su pago está topado por la cuota del jugador. Si la cuota
   no cubre el gas, la diferencia la absorbe **nuestro** keeper, no el jugador.

Y una tercera, que hace la calibración fácil: `gasPrice` se **fija en la petición**, no al
cumplir. Lo único que varía al cumplir es `gasUsed`. No hay riesgo de que una subida del gas
entre la petición y el cumplimiento rompa la cuenta.

## La medición (no se adivina)

```
cd contracts && npx tsx scripts/measure-vrf-cost.ts [--from-block N] [--chunk 200] [--margin 1.5] [--json]
```

Lee `RandomSeedRequested.fee` (lo que puso el jugador) y `RandomSeedFulfilled.paymentAmount` /
`refundAmount` (lo que costó y lo que volvió), los empareja por `reqHash` y da mediana, p95 y el
valor recomendado. Es de solo lectura: sin clave, sin transacción, RPC público.

> El nodo de Saigon limita `eth_getLogs` a **200 bloques por llamada**. Para ventanas largas hay
> que localizar el bloque por timestamp (búsqueda binaria sobre `getBlock`) y medir alrededor, no
> barrer cien mil bloques.

### Lo medido el 2026-11-16 (bloques 57 706 000 – 57 772 300, 4 cumplimientos)

| Concepto | Valor |
|---|---|
| Coste real por cumplimiento (mediana) | **0,002226 RON** |
| Coste real p95 | **0,002740 RON** |
| Cuota que se le pedía al jugador | 0,01 RON |
| Devuelto a los jugadores | 0,03041 RON en total (≈ 0,0076 por duelo) |
| Fallos de callback | 0/4 |

**No existe subsidio.** La cifra de `PRE-MAINNET-CHECKLIST.md` C11 («~2,7M gas → 0,081 RON, el
keeper pone 0,031») describía el gas del **ciclo completo del duelo**, no el del cumplimiento, y
el valor on-chain ya era 0,01, no 0,05. Corregido en el checklist con esta medición.

## El valor recomendado

`p95 × 1,5` → **0,0041 RON**. El margen de 1,5 no es un número redondo: `gasPrice` se fija en la
petición, así que solo `gasUsed` varía, y lo observado es 218k–270k (≈1,23× entre mediana y p95).
1,5 deja 50 % de holgura sobre el peor caso medido y sigue muy por debajo del 0,01 actual.

Bajar la cuota no cuesta nada al jugador (se le devuelve el sobrante) y ayuda al onboarding: un
jugador nuevo necesita tener 0,0041 RON, no 0,01. Esa es la razón de hacerlo, no el ahorro.

## Aplicar

```
cd contracts && npx tsx scripts/set-vrf-fee-fallback.ts --ron 0.0041 --dry-run   # primero
cd contracts && npx tsx scripts/set-vrf-fee-fallback.ts --ron 0.0041
```

Requiere `DEPLOYER_PRIVATE_KEY` con `DEFAULT_ADMIN_ROLE` en el vault. **Es una transacción
on-chain: la firma el director.** El script acepta `--dry-run` y verifica los límites del
contrato antes de enviar.

## Verificar (obligatorio, no opcional)

1. Leer el valor: `cast call <vault> "vrfFeeFallback()(uint256)" --rpc-url <saigon-rpc>` debe
   devolver 4 100 000 000 000 000 wei.
2. **Un duelo real de azar** con dos wallets y el tier mínimo. En el recibo:
   - `RandomSeedRequested.fee` = el valor nuevo;
   - `RandomSeedFulfilled.refundAmount` > 0 (el sobrante volvió);
   - `paymentAmount` ≤ `fee`.
3. Confirmar que el jugador sigue recibiendo su resultado (no basta con que la transacción pase).
4. Repetir la medición al día siguiente: si el p95 subió, el margen de 1,5 es el que se ajusta,
   no la cuota leyendo un solo duelo.

## Cuándo volver a medir

- Tras cualquier upgrade del coordinador o del vault que cambie el camino de cumplimiento.
- Tras un cambio de modelo de gas en Ronin (post-hardfork L2), porque mueve `gasUsed`.
- Si `vrf-sla-missed` o `vrf-fulfillment-failing` empiezan a disparar con más frecuencia: la
  cuota puede estar por debajo del coste y el keeper pagando la diferencia.

## Lo que este runbook no cubre

El **saldo RON del operator** para break-glass y el coste de la transacción de cumplimiento como
gas del keeper: eso vive en `operator-wallet-down.md` y en la propuesta de operator wallet de
`odd/tasks/autonomia-sistema.md`.
