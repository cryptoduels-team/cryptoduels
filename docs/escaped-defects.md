---
Currency: 2026-12-05 (cuarta entrada, del enterprise-review de PR #1819)
---

# Registro: defectos que se escaparon del review

> **Clase: X (registro)**

Un reviewer que no sabe qué se le escapó no mejora: cada review empieza de la misma
ignorancia. Este registro guarda los defectos que llegaron a producción —o a un entorno
compartido— habiendo pasado el review, y convierte cada uno en la comprobación que lo
habría atrapado.

**La fuente es el hecho, no la memoria.** Se escribe al cerrar el postmortem de un
incidente o al detectar el escape post-merge. Si no se registra en ese momento, no se
registra.

## Cómo se escribe una entrada

Cuatro campos, sin prosa:

| Campo | Qué responde | Ejemplo de lo que NO vale |
|---|---|---|
| **Síntoma** | Qué se vio, con fecha, PR y entorno | «falló el withdraw» |
| **Causa raíz** | El defecto real, no dónde se manifestó | «el test estaba mal» |
| **Punto ciego** | Qué lente o agente lo tenía en scope y no lo vio; `ninguno` si no estaba en scope | «se nos pasó» |
| **Regla** | La comprobación concreta que lo habría atrapado | «tener más cuidado» |

Formato de entrada:

```md
### YYYY-MM-DD — {título corto}

- **Síntoma**: {qué se observó, PR/incidente, entorno}
- **Causa raíz**: {defecto real}
- **Punto ciego**: {lente o agente con scope} | ninguno
- **Regla**: {test, gate o pregunta que lo atrapa} → {estado: propuesta | implementada (ruta)}
```

## Registro

### 1. La ABI compartida decía payable y el contrato no lo era

- **Síntoma**: 2026-11-14, Saigon. Ningún duelo de azar podía crearse desde la UI: la
  transacción revertía antes de minarse. Los juegos de habilidad funcionaban porque envían
  `0n`.
- **Causa raíz**: `packages/shared/src/constants/vault-abi.ts` declaraba
  `createDuelIntent` como `payable`; el contrato desplegado no lo es. El gate de
  paridad compara selectores, y `payable` no cambia el selector.
- **Punto ciego**: `check-abi-parity` (compara firmas, no mutabilidad) | ningún agente
  miraba la mutabilidad contra el artefacto.
- **Regla**: paridad de `stateMutability` contra el artefacto desplegado →
  implementada (`packages/shared/src/constants/vault-abi.mutability.test.ts`).

### 2. El keeper del oráculo se apagaba sin decirlo

- **Síntoma**: 2026-11-13/14, Saigon. El coordinador recibía peticiones y nadie las
  cumplía; los duelos esperaban al vencimiento. El log no decía nada.
- **Causa raíz**: `startVrfOracleIfConfigured` devolvía `undefined` con un `return`
  mudo cuando faltaba el cliente WebSocket o la configuración.
- **Punto ciego**: el review de ese PR no tenía cazador de fallos silenciosos | ningún
  test cubría la capa de configuración.
- **Regla**: log explícito del estado del keeper + `vrf-oracle.test.ts` sobre la
  decisión de arranque → implementada
  (`apps/worker/src/config/vrf-oracle.test.ts`).

### 3. Un byte de menos en el uWitness

- **Síntoma**: 2026-11-13, Saigon. Cada cumplimiento del oráculo fallaba con
  `Address "0x7e5f…" is invalid`; el duelo se quedaba ACTIVE hasta expirar.
- **Causa raíz**: `proof-args.ts` recortaba el hex con `slice(2, 40)`: 38 caracteres,
  19 bytes, cuando el contrato espera una dirección de 20.
- **Punto ciego**: la suite cubría el prover, no la conversión al tipo del contrato.
- **Regla**: invariante estructural del uWitness a 20 bytes, con caso contrario → implementada
  (`apps/worker/src/vrf/proof-args.test.ts`).

### 4. Tres gates de la casa fallaban en verde

- **Síntoma**: 2026-12-05, review de PR #1819 (local, no llegó a producción). El gate
  `check-forge-fmt` daba PASS con `forge` ausente (rc=1 sin diffs parseables leía como verde);
  el carve-out de `check-file-size` comparaba tokens contra el working tree en vez del commit;
  `evaluateFallback` crasheaba con TypeError en su propio comando documentado.
- **Causa raíz**: los gates son código — y su propio rama de fallo nunca se ejercitó.
- **Punto ciego**: ninguno de los tres tenía un fixture que los pusiera en rojo por la rama
  rota; el review los encontró solo porque un refuter trazó el flujo a mano.
- **Regla**: un gate nuevo no cuenta hasta que se le ha visto fallar — todo gate aterriza con
  branch fixtures que lo ponen en rojo por cada camino de fallo (herramienta ausente, ejecución
  rota, entrada vacía). Implementada: forge-fmt via `check-forge-fmt.branches.test.mjs`,
  carve-out via F3-G7.12/F3-G7.13 (dirty-tree whitewash), fallback via INT.2 (no-crash + shape).

## Cómo se usa

- **`enterprise-review` Paso 3.4** lee este registro antes de proponer anti-patrones: la
  fuente es lo que se escapó, no la intuición de la ronda. Cada anti-patrón nuevo cita la
  entrada de la que sale.
- **Un escape repetido dos veces deja de ser anti-patrón y pasa a gate mecánico** (test,
  hook o pregunta obligatoria del senior gate). La prosa no se recuerda; un gate sí.
- **Retención**: es evidencia. No se edita una entrada cerrada; se añade otra y se
  enlazan. Si la regla cambia, la entrada vieja queda como historia.
