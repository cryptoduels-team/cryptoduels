# Postmortem: <nombre corto del incidente>

> **Clase: T (plantilla)**

Fecha: <YYYY-MM-DD> · Autor: <nombre> · Revisores: <nombres> · Estado: DRAFT → SHIPPED
Severidad: SEV1/SEV2 · Detección: alert / reporte de usuario / propia observación
Impacto en fondos: <monto USDC o "none"> · Impacto en duelos: <count cancelled/affected>

## Resumen

<2-4 oraciones para una persona que no estaba presente. Qué ocurrió, quién fue
afectado, cómo se resolvió. Sin culpas, sin eufemismos.>

## Impacto

| Dimensión | Número |
|---|---|
| Fondos de jugadores bloqueados / perdidos / mal pagados | <monto USDC> |
| Duelos afectados | <count> |
| Duración (inicio → completamente mitigado) | <hh:mm> |
| MTTD (primera señal → detección confirmada) | <hh:mm — o "detección manual, sin alerta"> |
| Clasificación RGPD (¿vulneración de datos personales?) | <yes → deber de 72h activado en <time> / no> |
| Clasificación CRA (¿vulnerabilidad explotada activamente?) | <yes → relojes de ENISA iniciados en <time> / no> |

Las clasificaciones alimentan `docs/compliance.md` R5/C5. Si alguna es "yes", el
reloj regulatorio comienza en la detección, no en la creación de este documento.

## Línea de tiempo (UTC)

| Hora | Evento | Fuente |
|---|---|---|
| <ts> | <qué se observó — log line, alert, tx> | <enlace a log/hash de tx/PR> |

Incluir: primera alerta, primera acción humana, mitigación aplicada, verificación
ejecutada, aviso de fin. El par MTTD/MTTR se calcula de esta línea — si la
detección fue manual (sin alerta), anotarlo explícitamente: es una acción de
mejora, no una vergüenza.

## Causa raíz

<El mecanismo, no el instante. "Por qué" al menos tres niveles de profundidad —
detenerse cuando la respuesta es algo que podríamos haber cambiado. Referenciar
el código por ruta.>

## Qué salió bien / Qué salió mal

- ✅ <velocidad de detección, guarda que se mantuvo, doc que salvó el día>
- ❌ <alerta faltante, doc desactualizado, acción improvisada>

## Acciones

| # | Acción | Tipo | Responsable | Plazo | Issue/PR vinculado |
|---|---|---|---|---|---|
| 1 | <cambio concreto, verificable> | fix / test / doc / process | <nombre> | <fecha> | <enlace> |

Todo incidente que toque fondos requiere al menos una acción de invariante o de
pruebas (`contract-invariant-testing`, tests hooks-bridge) — "ser más cuidadosos"
no es una acción.

## Actualizar otros documentos

- [ ] `docs/security/threat-model.md` — ¿nueva amenaza o fila con brecha?
- [ ] `docs/compliance.md` — ¿cambio de clasificación/estado?
- [ ] `docs/product/PRE-MAINNET-CHECKLIST.md` — ¿brecha expuesta, fila actualizada?
- [ ] Runbook relevante actualizado a partir de este evento (corregir pasos
      desactualizados mientras el dolor es reciente).