# Verification loop — evidencia, refutación, re-enfoque y números

Detalle de los pasos 0.0, 1.3b, R4 y F.0 de `../SKILL.md`. El bucle tiene dos mitades:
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
