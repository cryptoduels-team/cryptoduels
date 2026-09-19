<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Modelo de amenazas — <sistema o lanzamiento>

<Fecha de modelado, ADR/elemento de checklist propietario y cadencia de revisión.
Este documento es advisory: produce una lista de brechas, nunca bloquea un pipeline.>

## Activos

| Activo | Valor | Dónde reside | Necesidad de Confidencialidad / Integridad / Disponibilidad |
|---|---|---|---|
| Saldos USDC del usuario | dinero directo | contratos `CryptoDuelsVault` / `GameResolver` | C·I·D |
| Claves privadas del jugador | control total de fondos | billetera del usuario (nunca lado servidor) | C·I |
| Identidad SIWE (dirección de billetera, sesiones) | datos personales (RGPD) | sesiones del worker, JWTs | C·I |
| Estado del duelo | corrección del juego | memoria del worker + Redis | I·D |
| Billetera caliente del operator | paga gas por resoluciones | signador del worker | C·I·D |
| Reputación de la plataforma | confianza del usuario | todo | I·D |

## Fronteras de confianza

1. Navegador ↔ aplicación Next.js (HTTP, payloads RSC)
2. Navegador ↔ WebSocket del worker (mensajes autenticados con SIWE)
3. Worker ↔ Redis (estado compartido entre instancias)
4. Worker ↔ RPC de Ronin + billetera del operator (escrituras en cadena salientes)
5. Billetera del usuario ↔ contratos (llamadas on-chain directas, aprobaciones)
6. Frontend ↔ eventos on-chain (ruta de verificación de resultados)

## STRIDE por superficie

Para cada frontera, listar las amenazas con la mitigación ya en lugar o una brecha.

| Frontera | Categoría de amenaza | Amenaza | Mitigación (existente o PROPUESTA / BRECHA) |
|---|---|---|---|
| Navegador ↔ Next.js | Suplantación | cookie de sesión / JWT forjada | JWT httpOnly+secure, protección contra replay de nonce SIWE |
| Navegador ↔ Next.js | Suplantación | tampering en payload RSC / input de formulario | Validación Zod en cada frontera, CSP con nonce |
| Navegador ↔ Next.js | Repudio | reclamo falso de depósito/retiro | eventos on-chain como verdad fundamental, logs de auditoría estructurados |
| Navegador ↔ WS del worker | Suplantación | conectar como otro jugador | Firma SIWE verificada en el servidor antes de cualquier handler |
| Navegador ↔ WS del worker | Suplantación | inyección de mensajes, CSWSH | allow-list de origen, esquemas de unión discriminada de Zod |
| Navegador ↔ WS del worker | Denegación de servicio | inundación de mensajes, acaparamiento de cola | límite de tasa con token-bucket por conexión, topes de cola |
| Navegador ↔ WS del worker | Elevación de privilegios | operaciones de matchmaking sin autenticar | el estado de autenticación pone puertas a cada comando |
| Worker ↔ Redis | Divulgación de información | fuga de datos de sesión | solo red interna, sin secretos almacenados en texto plano |
| Worker ↔ Redis | Suplantación | divergencia de estado en outage | política de cierre seguro (ADR-0008), ops atómicas Lua |
| Worker ↔ RPC de Ronin | Suplantación | respuestas de RPC maliciosas | confirmación de eventos mediante lecturas on-chain, getLogs con checkpoint |
| Worker ↔ RPC de Ronin | Elevación de privilegios | abuso de clave del operator | topes de volumen, cola de nonce, manual de rotación de claves |
| Usuario ↔ contratos | Suplantación | concesión excesiva de aprobación | flujos de aprobación por monto exacto, nunca sin límite |
| Usuario ↔ contratos | Repudio | resultado de juego disputado | compromiso VRF, evento `DuelResolved`, verificación de seed |
| Frontend ↔ on-chain | Divulgación de información | datos de jugador sobreexpuestos | solo mostrar dirección/nombre RNS; sin PII fuera de cadena |

## Brechas conocidas y acciones

| Brecha | Severidad | Responsable | Fecha objetivo |
|---|---|---|---|
| <brecha> | <baja/media/alta> | <nombre> | <AAAA-MM-DD> |

## Revisión

- Modelado por: <nombre> — fecha: <AAAA-MM-DD>
- Siguiente revisión: ante cambio de contrato, nuevo tipo de juego o actualización
  importante de dependencias.