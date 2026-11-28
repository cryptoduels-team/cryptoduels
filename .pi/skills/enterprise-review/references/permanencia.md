# Cada corrección es permanente

Un escape repetido ya obliga a un gate. **Todo finding aplicado** —aunque sea la primera vez—
responde antes de cerrar la ronda a una sola pregunta: *¿cómo impido que un agente lo vuelva a
escribir, sin que nadie tenga que cazarlo a mano?* Arreglar el archivo corrige el síntoma; la
salida permanente corrige la clase. Sin esa pregunta, la review produce parches que el siguiente
agente deshace.

**Una regla escrita es una de cinco salidas, no la predeterminada.** Casi siempre hay una más
barata y más dura.

## Las cuatro preguntas, en este orden

Se para en la primera que sirva. El orden es de más barato-a-mantener a más caro-a-mantener.

1. **¿Puedo rediseñar para que el error sea imposible?** No «detectarlo»: que no exista la forma de
   escribirlo. Es la única salida que no necesita que nadie recuerde nada.
2. **¿Lo detecta un linter o un tipo?** Sintaxis o patrón de texto: lo más barato que existe.
3. **¿Puede el agente detectarlo ejecutando y revisando su propio trabajo?** Necesita lógica,
   estado o datos reales: script con test, contrato o property test.
4. **¿Necesita una regla escrita?** Solo si nada de lo anterior puede computarlo.

## Las cinco salidas

| Salida | Cuándo | En este repo ya significa |
|---|---|---|
| **Rediseño** | el error existe porque la API lo permite | `scripts/check-layer-imports.mjs` (imports cruzados imposibles), React Compiler (prohíbe memo manual), `noBarrelFile` |
| **Lint** | patrón superficial, sintaxis o texto | regla de Biome en `error` · entrada de `rules.yaml` del área |
| **Verificación** | hace falta ejecutar: estado, fondos, contratos, datos | `scripts/check-*.mjs` + su test · property tests · invariantes de Foundry |
| **Regla escrita** | juicio humano que hoy no se computa | ADR (`docs/adr/`) + skill del área · `docs/escaped-defects.md` si escapó |
| **Revisión humana** | decisión de producto o riesgo aceptado | senior gate · judgment-day · la pregunta obligatoria en R3 |

**Regla escrita y revisión humana son legítimas, no un fracaso.** Lo que no se acepta es una
regla en prosa suelta disfrazada de solución: si no la lee nadie en el momento correcto, no
protege. Un ADR al menos se cita, y el trajectory gate bloquea un `biome-ignore` sin razón
declarada.

## Lo que no cambia

**La salida entra en este mismo PR.** Prometida para después es prometida para nunca: el diff de
la review es el único momento en que el defecto está fresco y el contexto a mano.

**Verificar que dispara**, no solo que existe: escribir la violación real y ver que el gate la
marca (regla del propio repo en `docs/product/CONVENTIONS.md` §«Cómo se verifica un cambio de
lint»). Un gate que nunca se ha visto fallar es un gate no verificado.

**Si el rediseño es caro, se dice el precio y se decide.** Un rediseño que cuesta una semana
para un defecto de una vez al año no es la respuesta: se elige la salida de abajo y se anota el
porqué en el ADR. Lo que no vale es elegir la prosa por comodidad y llamarlo decisión.

## R4-K.1 — el ledger

En R4-K, cada finding confirmado y corregido cierra con una fila:

```
| # | Error (qué fallaba) | Severidad | Fix aplicado (ronda) | Salida permanente | Dónde queda | Verificado |
```

- Una fila sin gate visto fallar queda `no verificado` y el finding no se cierra.
- Caso puntual: `Salida permanente: N/A — error puntual, sin patrón reproducible`.
- El ledger completo se guarda en Engram `review/{branch}/{sha7}/R4-K/ledger`.

Las 5 salidas y su orden no se repiten aquí: viven arriba, con su significado en este repo
en `SKILL.md` §R4.1.
