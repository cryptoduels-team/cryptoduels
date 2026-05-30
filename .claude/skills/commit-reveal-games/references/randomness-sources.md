# Fuentes de Aleatoriedad en Ronin — Análisis 2026

## Estado post-migración OP Stack (mayo 2026)

Ronin mainnet completó su migración a OP Stack L2 el 12 de mayo de 2026 (bloque #55,577,490).
Saigon testnet migró el 5 de febrero de 2026 (bloque #45,528,550, chain ID 202601).

## `block.prevrandao` (EIP-4399)

**Fuente:** En Ronin OP Stack L2, `block.prevrandao` proviene del RANDAO del beacon L1 de Ethereum
(via derivación de bloques OP Stack / Bedrock). No es el RANDAO de la propia Ronin.

**Riesgo real:** El secuenciador de Ronin tiene influencia limitada sobre el valor (similar a 1 bit
de influencia de un validador L1). Un operador del secuenciador puede seleccionar entre opciones
limitadas de valor prevrandao. La ventana de manipulación es pequeña pero no nula.

**Cuándo es aceptable:** Tie-break en duelos RPS low-stake (entry fee < ~$100). La probabilidad
de que un secuenciador manipulation sea económicamente rentable vs el costo de manipular es baja.

**Cuándo NO usar:** Stakes > $1.000 por duelo, o cualquier escenario donde el secuenciador tenga
incentivo económico superior al costo de oportunidad de manipular.

**Anti-patrón:** usar `blockhash(block.number - 1)`. En OP Stack post-Bedrock, los bloques son
frecuentes y `blockhash` expira en ~256 bloques (~512s a 2s/bloque = ~8.5min). Sigue siendo
menos seguro que `prevrandao` en todos los escenarios.

## Ronin VRF (nativo)

Servicio VRF nativo de Ronin, desplegado en mainnet y Saigon:

| Red | Dirección VRF Coordinator Proxy |
|-----|--------------------------------|
| Ronin mainnet (chainId 2020) | `0x16a62a921e7fec5bf867ff5c805b662db757b778` |
| Saigon testnet (chainId 202601) | `0xa60c1e07fa030e4b49eb54950adb298ab94dd312` |

**Costo:** 0.01 USD (en RON) + oracle gas fee por request.

**Cuándo usar en CryptoDuels:**
- Cualquier juego donde la aleatoriedad es el resultado principal (CoinFlip, Dice) → patrón VRF-instant del MVP
- Tie-break en commit-reveal cuando entry fee > $1.000 por duelo

**Docs:** https://docs.roninchain.com/developers/tools/vrf

## SWC-120 — Bad Randomness

Referencia formal: [SWC-120 (swcregistry.io)](https://swcregistry.io/docs/SWC-120/).

El commit-reveal con salt de 256 bits + Ronin VRF para tie-break de alto stake mitiga SWC-120
completamente. El uso de `block.prevrandao` para tie-break low-stake no es SWC-120 — la justificación
correcta: la influencia del secuenciador es limitada (~1 bit sobre el valor RANDAO de L1) y los
stakes son bajos (< $1k). Nota: en la rama de empate de `_resolve`, `prevrandao` es la única entropía
— el salt se consumió en la verificación del commitment y no entra en el tie-break. Eso es esperado:
el salt protege la ELECCIÓN (fase commit-reveal), no el desempate. Documentarlo explícitamente en auditorías.

## Tabla de decisión

| Caso de uso | Fuente recomendada | Justificación |
|-------------|-------------------|---------------|
| Juego sin elección (CoinFlip) | Ronin VRF | Aleatoriedad es el resultado completo |
| RPS — elección oculta | Commit-reveal (esta skill) | El patrón domina la aleatoriedad |
| RPS — tie-break, entry fee < $1k | `block.prevrandao` | Manipulación no es rentable |
| RPS — tie-break, entry fee > $1k | Ronin VRF | Costo de manipulación puede justificarse |
| Cualquier game N>2 jugadores | Re-diseñar, no usar commit-reveal clásico | Last-revealer attack severo |
