# Matriz de cumplimiento — CryptoDuels

> **Clase: F (ficha técnica)**

Alcance: RGPD y Ley de Resiliencia Cibernética de la UE (CRA, por sus siglas en inglés *Cyber Resilience Act*) únicamente. NIS2 queda fuera de alcance por decisión: una plataforma de juegos dApp P2P no es una entidad esencial/importante según NIS2; una nueva evaluación requiere un ADR nuevo (p. ej., si el producto se integra en infraestructura de pagos o intermediación de identidad). Plantilla:
`docs/templates/compliance.md`. Documento de carácter consultivo (advisory) — las brechas (gaps) se rastrean y este archivo nunca genera un bloqueo (not a release gate).
Andamiaje derivado de alfred-dev v0.7.0 (MIT) — ver docs/NOTICE-alfred-dev.md.

Última revisión: 2026-08-31.

## RGPD

| # | Requisito | Control en CryptoDuels | Evidencia | Estado |
|---|---|---|---|---|
| R1 | Base jurídica y minimización de datos | La autenticación almacena solo la dirección de la billetera (SIWE) y metadatos de conexión; sin nombre, correo electrónico ni perfiles basados en IP en los datos de la aplicación | `apps/worker/src/auth/siwe.ts`, manejo de sesión `ws/` | HECHO |
| R2 | Derecho de acceso (right of access) | El estado fuera de cadena por dirección es pequeño y enumerable (claves de sesión/cola en Redis, registros estructurados); el historial en cadena es público por diseño | `docs/product/STACK.md` (uso de Redis), convenciones de registro en `AGENTS.md` | PARCIAL — aún no hay procedimiento formal de DSAR |
| R3 | Derecho de supresión (right to erasure) | Las claves de Redis tienen TTL; las sesiones mueren con la conexión; la supresión = borrar por dirección desde Redis + ventana de retención de registros. El historial de cadena es inmutable: base jurídica documentada (ejecución del contrato), no discutida | `docs/adr/0008-redis-fail-closed.md`, convenciones de Redis del worker | PARCIAL — manual de supresión pendiente (ver brecha G1 más abajo) |
| R4 | Protección de datos desde el diseño (data protection by design) | Validación de límites en cada superficie; los registros son estructurados y contienen solo dirección de billetera + acción + hashes de tx — la dirección es dato de clave pública seudónimo, mantenida con propósito limitado | `packages/shared` esquemas Zod, `data-validation-patterns`, reglas de registro en `AGENTS.md` | HECHO |
| R5 | Notificación de brecha en 72h | Las severidades de incident-response + postmortem incluyen un paso de clasificación RGPD | `docs/runbooks/`, skill `incident-response` | HECHO (drill pendiente) |
| R6 | Registros de actividades de tratamiento | La sección de flujo de datos de este documento es el registro de trabajo | abajo | PARCIAL — un flujo registrado |

### Registro de flujo de datos

**Inicio de sesión SIWE.** Dirección + nonce de un solo uso + mensaje firmado →
`apps/worker/src/auth/siwe.ts` verifica firma, dominio, chainId, URI,
expiración → sesión keyeada por dirección en Redis con TTL. Propósito:
autenticar. Base jurídica: ejecución de un contrato (la plataforma de duelos).
Transferencia: ninguna a terceros (el proveedor RPC solo ve datos de tx enviados
para la sesión). Retención: duración de la sesión + TTL de colas.

Nuevas actividades de procesamiento (vías de pago, KYC, listas de marketing) requieren
agregar una fila de flujo aquí **y** revisar la base jurídica antes de publicar.

**Analítica de producto.** Eventos agregados de flujo de juego (`duel_created`,
`duel_resolved`, `duel_mismatch`, `deposit_confirmed`, `withdraw_confirmed`) con
propiedades no identificativas (tipo de juego, tier, importe redondeado, resultado
win/loss derivado **en el navegador**, id de duelo) → `@vercel/analytics`, que los
envía al endpoint **del propio dominio** (`/_vercel/insights`). Propósito: medir
conversión y detectar discrepancias entre el servidor y la cadena. Base jurídica:
interés legítimo en producto (analítica sin cookies ni fingerprinting); pendiente de
confirmar contra la postura de la AEPD antes de publicar. **No se envía ninguna
dirección de wallet**: `duel_mismatch` enviaba las dos direcciones y se corrigió en
la capa `feat/web-game-analytics` (ver `shared/lib/analytics.ts`, regla de
privacidad del módulo). Transferencia: Vercel Inc. como encargado del tratamiento
(DPA de Vercel); el proveedor RPC no interviene. Retención: según la retención por
defecto de Vercel Web Analytics (agregada, sin datos personales directos).
**Feed de actividad del landing.** Últimos duelos resueltos (tipo de juego, premio,
bloque, hash de transacción, marca de tiempo) → el worker los guarda en Redis (LIST
acotada, TTL 24 h) y los publica en `GET /activityz`; el frontend los lee **por el
servidor** (`apps/web/app/api/activity`) y los muestra en la portada. Propósito:
señales de actividad real (credibilidad del producto). Base jurídica: interés
legítimo; la información on-chain ya es pública, pero el feed la agrega. **Direcciones
de wallet: se truncan a 6+4 caracteres en la frontera de la API**, no en el navegador
(`route.ts` → `shortenAddress`), así que la dirección completa no sale hacia el cliente
ni entra en la caché; y el endpoint del worker **no envía cabeceras CORS**, de modo que
ningún sitio de terceros puede rasparlo desde el navegador de un visitante. Retención:
24 h en Redis; la página no almacena nada. Transferencia: ninguna a terceros.

**Contadores de producto del landing.** Agregados del estado del producto (duelos en
curso, jugadores en cola, duelos resueltos hoy, USDC en escrow y latencia media de
resolución) → el worker los publica en `GET /statsz` y el frontend los lee **por el
servidor** (`apps/web/app/api/stats`, caché de 30 s con revalidación en segundo plano)
para el ticker del lobby y la banda de cifras de la portada. Propósito: mostrar
actividad real en lugar de números ilustrativos. Base jurídica: interés legítimo;
**no se trata ningún dato personal**: no hay direcciones de wallet, ni identificadores
de jugador, ni cookies, ni fingerprinting, y el endpoint sólo devuelve recuentos y
un total agregado. Cuando una cifra no se puede medir, la respuesta es `503` y la
interfaz **oculta el dato en vez de pintar un cero** (la portada muestra cero sólo
mientras el producto está en desarrollo, decisión de producto documentada).
Retención: la caché del servidor guarda el agregado 30 s y una copia de gracia de 60 s;
no se persiste nada por visitante. Transferencia: ninguna a terceros.

## Ley de Resiliencia Cibernética de la UE (Cyber Resilience Act)

| # | Requisito | Control en CryptoDuels | Evidencia | Estado |
|---|---|---|---|---|
| C1 | Seguridad por diseño (Anexo I-1) | Modelo de amenazas STRIDE por release, protecciones de secretos, políticas fail-closed, circuit breakers | `docs/security/threat-model.md`, hooks-bridge (retirado con OpenCode 2026-09-09, ver `docs/HOOKS-INVENTORY.md`), ADR-0008 | HECHO |
| C2 | Sin vulnerabilidades explotables conocidas al release (Anexo I-2) | `pnpm audit --audit-level=moderate` por ship; hook dependency-watch marca cambios en package.json | `docs/product/PRE-MAINNET-CHECKLIST.md` A18, `hooks/dependency-watch.ts` | HECHO |
| C3 | Manejo y divulgación de vulnerabilidades (Anexo I-3) | Proceso de seguridad y punto de contacto definidos; los fixes se publican con trazabilidad de conventional-commit | `docs/product/SECURITY.md` | PARCIAL — la divulgación de contacto necesita una dirección publicada antes del mainnet |
| C4 | SBOM | Procedimiento de generación por workspace con CycloneDX; se adjunta a los artefactos de release | `docs/templates/sbom.md` | ABIERTO — la primera generación es previa a la primera etiqueta de release |
| C5 | Reporte de incidentes a ENISA (24h/72h/14d) | Los playbooks clasifican las vulnerabilidades con explotación activa como reportables dentro del postmortem | `docs/runbooks/`, skill `incident-response` | HECHO (drill pendiente) |
| C6 | Actualizaciones durante la vida útil soportada | Stack pinheado con cadencia de actualización documentada; rutas de upgrade de gentle-ai/hardhat/next cubiertas por skills | `docs/product/STACK.md`, skill `next-upgrade` | HECHO |

## Veredicto

| Área | Veredicto | Brechas abiertas | Responsable | Objetivo |
|---|---|---|---|---|
| RGPD | Parcial — postura sólida, procedimientos ligeros | G1 procedimiento DSAR/supresión; R6 completitud del registro | responsable | pre-mainnet |
| CRA | Parcial — ingeniería hecha, documentación ligera | C3 contacto de divulgación publicado; C4 primera ejecución SBOM | responsable | pre-mainnet |

Las brechas aquí alimentan los items E-group de `docs/product/PRE-MAINNET-CHECKLIST.md`; cerrarlas es
trabajo ordinario, no un bloqueo que este documento mismo aplique.