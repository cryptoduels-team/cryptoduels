<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Matriz de cumplimiento — <alcance>

Ámbito: RGPD (protección de datos de la UE) y Ley de Resiliencia Cibernética de
la UE (CRA) exclusivamente. NIS2 está fuera de ámbito por decisión: una plataforma
de juegos dApp P2P no es una entidad esencial/importante bajo los sectores de
NIS2. Última revisión <AAAA-MM-DD>.

## RGPD

| # | Requisito | Control en CryptoDuels | Evidencia | Estado |
|---|---|---|---|---|
| R1 | Base jurídica y minimización de datos | Auth solo almacena dirección de billetera (SIWE), sin nombre/email; los nombres RNS se resuelven bajo demanda, no se persisten | `apps/worker/src/auth/` almacén de sesiones | ☐ |
| R2 | Derecho de acceso | Las direcciones en cadena son públicas; los datos de sesión fuera de cadena exportables por dirección | manual de acceso a datos del worker | ☐ |
| R3 | Derecho al olvido | JWT/sesión y claves de Redis eliminables por dirección; la historia en cadena es inmutable (documentado, base jurídica: ejecución del contrato) | `docs/product/SECURITY.md`, TTLs de Redis | ☐ |
| R4 | Protección de datos desde el diseño | Validación de fronteras, sin PII en logs (los logs estructurados llevan solo dirección + acción) | reglas de logging de hooks-bridge | ☐ |
| R5 | Notificación de brecha (72h) | Manual de respuesta a incidentes con severidad/ruta de escalación | `docs/runbooks/` | ☐ |
| R6 | Registros de tratamiento | Este documento lista los fines de tratamiento por categoría de datos | este archivo | ☐ |

Ejemplo de flujo de datos (llenar uno por tratamiento): login SIWE — dirección +
mensaje firmado → worker verifica la firma → JWT de sesión (claim de dirección)
en Redis con TTL. Finalidad: autenticar. Base: ejecución del contrato. Retención:
duración de la sesión. Ninguna transferencia a terceros excepto proveedor de RPC
(envío de transacciones).

## Ley de Resiliencia Cibernética de la UE

| # | Requisito | Control en CryptoDuels | Evidencia | Estado |
|---|---|---|---|---|
| C1 | Seguridad desde el diseño (Anexo I-1) | modelo de amenazas por lanzamiento, guardias de secretos, políticas de cierre seguro | `docs/security/threat-model.md`, ADR-0008 | ☐ |
| C2 | Sin vulnerabilidades explotables conocidas en el lanzamiento (Anexo I-2) | gate `pnpm audit` por ship + hook de dependencia-watch (PRE-MAINNET-CHECKLIST A18) | workflow CI, hooks-bridge | ☐ |
| C3 | Gestión y divulgación de vulnerabilidades (Anexo I-3) | proceso de seguridad + punto de contacto para divulgación | `docs/product/SECURITY.md` | ☐ |
| C4 | SBOM del producto | generado por workspace, retenido con los lanzamientos | output de `docs/templates/sbom.md` | ☐ |
| C5 | Reporte de incidentes a ENISA (24h/72h/14d) | playbook de respuesta a incidentes clasifica los eventos reportables | `docs/runbooks/` | ☐ |
| C6 | Actualizaciones durante la vida útil soportada | cadencia de actualización de dependencias, ventana de soporte documentada | `docs/product/STACK.md` | ☐ |

## Veredicto

| Área | Veredicto | Brechas por cerrar | Responsable | Fecha objetivo |
|---|---|---|---|---|
| RGPD | <compliant / parcial / brechas> | <lista> | <nombre> | <fecha> |
| CRA | <compliant / parcial / brechas> | <lista> | <nombre> | <fecha> |

Documento advisory: las brechas listadas aquí se rastrean como issues; esta matriz
nunca bloquea un pipeline por sí misma.