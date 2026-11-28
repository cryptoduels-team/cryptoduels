# Verification loop — evidencia, refutación, re-enfoque y números

Detalle de los pasos 0.0, 1.3b, Rx y F.0 de `../SKILL.md`. El bucle tiene dos mitades:
`enforce-skills` paso 5 fija **cómo se prueba** el cambio; este documento fija **quién
lo exige y qué pasa cuando la prueba falta o el hallazgo no se sostiene**.

## 1. Evidencia del autor (R0, antes de leer el diff)

El review no empieza en el diff: empieza comprobando que el autor ya demostró que su
cambio funciona. Sin eso, el revisor se convierte en el primer ejecutor de la app y una
ronda de review pasa a ser una sesión de debugging.

**Qué se exige**, leído del cuerpo del PR o de la respuesta de quien implementó:

| Campo | Válido | Inválido |
|---|---|---|
| Cómo se ejecuta | `pnpm --filter web test:run src/x.test.tsx`; ruta de clics `Depositar → 5 → aprobar` | «lo he probado» |
| Qué se observa | exit code, línea de log, mensaje en pantalla, fila en DB, mensaje WS | «funciona» |
| Evidencia | ruta de captura, nombre del test, salida pegada | «los tests pasan» |

**Gate**: falta cualquiera de los tres para el cambio principal → `BLOQUEO`
(`R0 | EVIDENCIA AUSENTE`) y no se abre R1. El bloqueo nombra qué falta y quién lo debe
aportar; no es un WARN silencioso. Tampoco lo sustituye el gate de tests del revisor
(Paso 1.5): ese prueba que el código actual pasa, no que el cambio hace lo que dice.

**Excepción única**: diff TRIVIAL sin ejecución posible (documentación, config,
tipografías) → registrar `N/A` con la razón. Un cambio de UI sin captura no es TRIVIAL.

**Caso contrario**: la evidencia incluye lo que **no** debe pasar — entrada rechazada deja
datos y contadores intactos, un duelo bloqueado no se inicia, un usuario sin permiso
recibe el error. Solo camino feliz = evidencia incompleta.

## 2. Refutación de hallazgos (R1, tras el dedupe)

Los seis agentes encuentran; no validan. Un finding CRITICAL falso cuesta una ronda y,
peor, un fix sobre código sano. Por eso, antes de clasificar y antes de tocar nada:

- Cada finding **≥ HIGH** pasa por `finding-refuter` (`.pi/agents/finding-refuter.md`): un
  subagente read-only con contexto fresco que lee **solo** la evidencia citada y el
  archivo, nunca el diff entero ni el resto de hallazgos.
- Veredicto obligatorio: `CONFIRMED` (la cita sostiene el defecto), `REFUTED` (la cita no
  lo sostiene o el código ya lo cubre), `UNKNOWN` (no se puede decidir sin ejecutar).
- **Default REFUTED**: sin cita reproducible que se sostenga en el archivo, el hallazgo no
  entra al dashboard. Un refuter que confirma todo no ha refutado nada.
- `REFUTED` → se descarta y se registra el motivo (auditoría de falsos positivos).
  `UNKNOWN` → se trata como HIGH sin resolver, nunca como descartado.
- Se refutan también los hallazgos **de rondas posteriores**: el sesgo del orquestador no
  cambia por ronda.

Coste: un subagente read-only por finding HIGH+, en paralelo. Más barato que una ronda de
fixes sobre un falso positivo.

## 3. Re-enfoque obligatorio (Rx)

El tope de 5 rondas frena, pero no corrige: seguir arreglando hallazgos en una cuarta
ronda de re-enfoque es cómo se llega a 50 rondas. Si `exit_condition` no se cumple al
terminar R3:

1. Rx **no empieza con fixes**. Empieza con una nota de re-enfoque de 10 líneas como
   máximo: qué patrón comparten los hallazgos que siguen saliendo, dónde nace (diseño,
   contrato de tipos, test que falta, requisito mal entendido) y qué cambia de estrategia
   (revertir el enfoque y rehacer, partir el PR, o parar).
2. La nota va al dashboard (`Rx | re-enfoque`) y a Engram `review/{branch}/{sha7}/R{ordinal}/reapproach` (el ordinal real de la ronda: `R4/reapproach`, `R5/reapproach`).
3. Solo después se ejecuta la ronda con la estrategia nueva.

Si el patrón es «requisito mal entendido» o «el PR es demasiado grande», la salida correcta
es parar y escalar al director, no una quinta ronda.

## 4. Tres números por PR (F.0)

Sin estos números no hay forma de saber si el pipeline sirve; el equipo de Claude Code lo
midió como +2x PRs mergeados y −40% reverts.

En el sprint journal, una línea por PR:

```
review-metrics: rounds={N} findings={B}/{H}/{M}/{L} escapes={N}
```

- `rounds`: rondas ejecutadas (R0 no cuenta).
- `findings`: por severidad, **tras** la refutación.
- `escapes`: defectos hallados después del merge de este PR. Se deja en `0` y se corrige al
  registrarlos en `docs/escaped-defects.md`: el registro es la fuente, no la memoria.
