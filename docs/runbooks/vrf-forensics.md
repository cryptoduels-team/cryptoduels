# Runbook: forense de un duelo de azar (VRF)

> **Clase: R (recetario)**

> **Cuándo usar esto.** Un duelo de azar (coin flip, dado) no llega a `DuelResolved`.
> Para la mitigación operativa, `vrf-callback-stuck.md`. Este documento responde a la
> pregunta anterior: **¿qué pasó exactamente con este duelo?** — con la cadena como
> única fuente de verdad y sin depender de la retención corta de logs.
>
> Las cinco consultas de aquí nacieron depurando el incidente del **2026-11-12**
> (duelo 10 de Saigon: expiró a los +322 bloques sin `FallbackAnnounced`). Son
> `eth_call` y `eth_getLogs` puros: ninguna escribe en cadena.

## Reglas que ahorran horas (leídas a golpes, no en teoría)

1. **`duels(id).vrfRequestHash == 0x0` NO prueba que no se pidió el VRF.** Las rutas
   de cancelación y expiración lo ponen a cero por higiene del struct
   (`CryptoDuelsVault.sol:153-155`, `171-173`, `216-218`). La prueba buena es el
   evento del coordinador en la transacción de creación (consulta 4).
2. **`event:poll_sweep_lag` es solo un log.** `getBlockNumberSafe` devuelve
   `latest - 2`; el tag `safe` de Ronin se usa únicamente para esa línea
   (`apps/worker/src/events/listener-recovery-strategy.ts`). Un `safe` que salta en
   bloques de 270 no es un listener atascado.
3. **El RPC público de Saigon limita `eth_getLogs` a 200 bloques inclusive.** 201
   devuelve `-32602`. Un `chunk` de 200 sin restar uno da 201 y falla siempre.
4. **Los duelos de habilidad no usan VRF.** Un callback atascado ahí no bloquea nada:
   el resultado lo fija la atestación del operador (ADR-0024). Solo los duelos con
   `skillAtMatch == 1` (CHANCE) dependen del oráculo.

## Variables

```bash
RPC=https://saigon-testnet.roninchain.com/rpc          # o el RPC de tu entorno
VAULT=0x7779d43095d3eee830b77aee9914e340d4253f20      # Saigon
COORD=0xa60c1e07fa030e4b49eb54950adb298ab94dd312      # coordinador de Ronin (desatendido desde el incidente)
```

### ¿Qué coordinador usa el vault AHORA? (ADR-0034)

El coordinador vive en un **immutable** de `VRFConsumer`, es decir, dentro del
bytecode de la implementación, no en el storage del proxy. Por eso el upgrade que
cambia de coordinador no migra estado, y por eso el `COORD` de arriba puede estar
equivocado sin que nada lo delate. Compruébalo antes de diagnosticar:

```bash
# 1. Implementación actual del proxy (slot EIP-1967)
cast storage $VAULT 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $RPC

# 2. El coordinador está horneado en el bytecode: búscalo ahí
cast code $(cast storage $VAULT 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $RPC | sed 's/^0x000000000000000000000000/0x/') \
  --rpc-url $RPC | grep -io "<coordinador-candidato-sin-0x>" | head -1
```

Si el coordinador propio (el que despliega `contracts/deploy/09-deploy-vrf-coordinator.ts`)
no aparece en ese bytecode, el vault sigue apuntando al coordinador de Ronin y el
keeper propio nunca recibirá una petición: los duelos de azar caerán en la escalera
de respaldo. El upgrade es `contracts/scripts/upgrade-vault-v12-vrf-coordinator.ts`.

**Antes de culpar al oráculo, comprueba en el coordinador propio**:

```bash
# ¿Tiene la clave del oráculo comprometida? Sin keyHash, nadie puede cumplir.
cast call $COORD "keyHash()(bytes32)" --rpc-url $RPC

# ¿Esta petición ya se cumplió? (seed == 0 significa que no)
cast call $COORD "getRequest(bytes32)((address,address,uint256,uint256,uint256,uint256,bool,uint256))" $REQ_HASH --rpc-url $RPC
```

## 1. Estado del vault y de los últimos duelos

Qué responde: ¿cuántos duelos activos hay, cuál es la ventana de expiración y en qué
estado quedaron los últimos duelos?

```bash
cast call $VAULT "duelCounter()(uint256)" --rpc-url $RPC
cast call $VAULT "activeDuelCount()(uint256)" --rpc-url $RPC
cast call $VAULT "duelExpirationBlocks()(uint256)" --rpc-url $RPC
cast call $VAULT "paused()(bool)" --rpc-url $RPC
# 12 campos: player1, player2, amount, gameType, tier, status, createdBlock,
# vrfRequestHash, drawSeed, drawSeedStored, feeBpsAtMatch, skillAtMatch
cast call $VAULT "duels(uint256)(address,address,uint256,uint8,uint8,uint8,uint256,bytes32,uint256,bool,uint16,uint8)" <DUEL_ID> --rpc-url $RPC
```

`status`: `0 PENDING · 1 ACTIVE · 2 RESOLVED · 3 CANCELLED · 4 EXPIRED`
(`packages/shared/src/types/duel.ts`). `skillAtMatch`: `1` = azar (VRF), `2` = habilidad.

## 2. Los dos relojes del respaldo

El fallback permissionless solo puede liquidar entre `createdBlock + FALLBACK_MIN_AGE`
y `createdBlock + FALLBACK_MIN_AGE + FALLBACK_REVEAL_WINDOW`. Si
`FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE >= duelExpirationBlocks`, el respaldo
pierde **siempre** contra la expiración y todo duelo de azar se reembolsa en silencio
— exactamente el fallo que cerró ADR-0033. El worker ya se niega a arrancar en esa
configuración; esta consulta es para verla desde fuera.

```bash
for f in FALLBACK_MIN_AGE FALLBACK_REVEAL_DISTANCE FALLBACK_REVEAL_WINDOW; do
  printf '%s = ' "$f"; cast call $VAULT "$f()(uint256)" --rpc-url $RPC
done
```

## 3. Qué eventos emitió el vault (¿se anunció el respaldo?)

```bash
# 200 bloques por consulta: es el techo del RPC, no una preferencia.
cast logs --from-block <FROM> --to-block <TO> \
  --address $VAULT "FallbackAnnounced(uint256,uint256)" --rpc-url $RPC
cast logs --from-block <FROM> --to-block <TO> \
  --address $VAULT "DuelExpired(uint256)" --rpc-url $RPC
cast logs --from-block <FROM> --to-block <TO> \
  --address $VAULT "DuelResolvedByFallback(uint256,uint256)" --rpc-url $RPC
```

Cero `FallbackAnnounced` para un duelo que terminó `EXPIRED` significa que **nadie
intentó liquidarlo**: el problema no es el oráculo solo, es que la escalera no corrió.

## 4. La prueba de si el VRF se pidió y si se cumplió

Esta es la consulta decisiva. Se mira la **transacción de creación** y los eventos del
coordinador, no el struct del duelo.

```bash
cast receipt <TX_DE_CREACION> --rpc-url $RPC        # logs, status, gasUsed
cast logs --from-block <FROM> --to-block <TO> --address $COORD --rpc-url $RPC
```

Qué mirar en el recibo: dos temas del coordinador
(`RandomSeedRequested` con la struct de la petición, y contabilidad de periodo
`NewPeriod` / `AllScoresUpdated`). Qué mirar en el rango: **cuántos
`RandomSeedRequested` hay y cuántos eventos de cumplimiento**. El 2026-11-12 la
medición fue 5 peticiones y 0 cumplimientos en ~200 000 bloques (~4,6 días).

> No busques `rawFulfillRandomWords`/`fulfillRandomWords`: el consumidor del vendor
> usa `_fulfillRandomSeed` (`contracts/contracts/vendor/VRFConsumer.sol`). Buscar los
> nombres de Chainlink no encuentra nada y hace concluir que no hay callback.

## 5. Diferenciar "el oráculo está mudo" de "nosotros no pedimos"

| Síntoma medido | Lectura |
|---|---|
| `RandomSeedRequested` sí, cumplimiento no, en horas | Oráculo mudo → `vrf-callback-stuck.md`, Caso A/B |
| `RandomSeedRequested` no, duelo nació ACTIVE | Nadie pidió la semilla: revisar la ruta de creación |
| Cero `FallbackAnnounced` en un duelo expirado | La escalera no corrió: incidente de worker, no de Ronin |
| Cumplimiento sí y `DuelResolved` no | Fallo del listener o del processor: mirar `event:` en logs |

## Cierre

Un duelo de azar sano recorre, en este orden y de forma observable:

`DuelCreated` → `RandomSeedRequested` (coordinador) → o bien el callback del oráculo,
o bien `FallbackAnnounced` + `DuelResolvedByFallback` → `DuelResolved`/notificación WS.

Si cualquiera de esos eslabones falta, este runbook dice cuál. Para el procedimiento
de mitigación y reembolso: `vrf-callback-stuck.md`. Para la decisión de diseño que
hace que nunca falte un dueño: ADR-0033.
