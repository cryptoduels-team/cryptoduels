---

name: mcp-security
description: >-
  Seguridad del Protocolo Model Context Protocol (MCP) para CryptoDuels.
  Cobertura: protocolo stateless (SEP-2575), transporte, OAuth, tokens,
  state handles, SSRF, URL validation, consentimiento local (SEP-1024),
  ciclo de vida de features (SEP-2596), y deprecaciones (SEP-2577).
  Triggers: MCP, stateless, server/discover, OAuth, SSRF, stdio,
  consent, state handle, token passthrough, deprecation, SEP-2575,
  SEP-1024, SEP-2596, SEP-2577, security best practices.
trigger: "cuando se integra, configura o audita servidores/clientes MCP"
scope: shared
auto_invoke:
  - "Security audit of MCP server integration"
  - "Configuring MCP client with proper security"
  - "Reviewing MCP OAuth flows"
  - "Setting up MCP server discovery"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/mcp*"
    - "**/aderyn*"
    - "**/serena*"
    - "**/code-review-graph*"
  priority: 80
  updated: "2026-09-08"
  mcp_spec: "2026-07-28"

---

# Seguridad MCP — CryptoDuels

> Reglas basadas en las especificaciones oficiales de MCP y los SEPs aprobados.
> Cada regla tiene fuente primaria verificable (URL).

---

## 1. Protocolo Stateless (SEP-2575)

**RULE MCP-S1 — Sin handshake `initialize` (BLOCKER)**
| SEP-2575 | Final |
El protocolo migrated a stateless. El RPC `initialize`, `ping`,
`logging/setLevel`, `resources/subscribe` están eliminados.
Cada request debe ser autónoma y autocontenida.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-S2 — `server/discover` obligatorio (BLOCKER)**
| SEP-2575 | Final |
Todos los servidores MCP deben implementar `server/discover`.
Los clientes pueden usarlo para obtener capacidades y versiones
soportadas antes de realizar llamadas.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-S3 — `_meta` en cada request (BLOCKER)**
| SEP-2575 | Final |
Cada request debe incluir en `_meta`:
- `io.modelcontextprotocol/protocolVersion` (string, obligatorio)
- `io.modelcontextprotocol/clientInfo` (Implementation, obligatorio)
- `io.modelcontextprotocol/clientCapabilities` (obligatorio)
- `io.modelcontextprotocol/logLevel` (opcional)
Una request con campos requeridos faltantes es malformed → `INVALID_PARAMS`.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-S4 — Header `MCP-Protocol-Version` en HTTP (BLOCKER)**
| SEP-2575 | Final |
En transport HTTP, el version debe pasarse como header HTTP:
`MCP-Protocol-Version: 2026-07-28`. Debe coincidir con el valor en `_meta`.
Si no coinciden → `400 Bad Request`.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-S5 — Per-request client capabilities (BLOCKER)**
| SEP-2575 | Final |
Las capabilities del cliente se declaran en cada request via `_meta`.
Un server no puede inferir capabilities de requests previas.
Si un request requiere una capability no declarada → `-32021 MissingRequiredClientCapability`.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-S6 — Cancelación via `notifications/cancelled` en stdio (WARNING)**
| SEP-2575 | Final |
En stdio: el cliente envía `notifications/cancelled` con el request ID.
En HTTP: cerrar el stream SSE = cancelación implícita.
Streams resumibles (Last-Event-ID) eliminados — contradicen stateless.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

---

## 2. Transporte y Deprecaciones

**RULE MCP-T1 — Streamable HTTP como transporte principal (BLOCKER)**
| SEP-2596 | Final |
HTTP+SSE transport está deprecated. Migrar a Streamable HTTP (POST-based).
Cada mensaje es un HTTP POST a un endpoint MCP; las respuestas llegan como
JSON object o SSE stream scoped a la request.
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md,
https://modelcontextprotocol.io/specification/draft/basic/transports

**RULE MCP-T2 — HTTP+SSE grace period (WARNING)**
| SEP-2596 | Final |
HTTP+SSE tiene 3 meses de grace period desde que SEP-2596 alcanzó Final.
Después de ese plazo: eliminación.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2596-spec-feature-lifecycle-and-deprecation.md

**RULE MCP-T3 — `logging/setLevel` eliminado (BLOCKER)**
| SEP-2575 | Final |
El log level se especifica per-request via `_meta` field
`io.modelcontextprotocol/logLevel`. No hay reemplazo RPC.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-T4 — `ping` eliminado (BLOCKER)**
| SEP-2575 | Final |
Eliminado en ambas direcciones. RPC normal ya prueba liveness del server.
Health checks por transport layer (HTTP keep-alives, SSE comments, STDIO process status).
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-T5 — `roots/list` deprecated (BLOCKER)**
| SEP-2577 | Final |
Reemplazado por MRTR `ListRootsRequest`. No incluir roots en `_meta`.
Roots se piden on-demand via MRTR para evitar payloads grandes.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2577-deprecate-roots-sampling-and-logging.md

**RULE MCP-T6 — `sampling/createMessage` deprecated (BLOCKER)**
| SEP-2577 | Final |
Reemplazado por integración directa con LLM provider APIs.
Server puede integrar directamente APIs de LLM para control total.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2577-deprecate-roots-sampling-and-logging.md

**RULE MCP-T7 — `notifications/roots/list_changed` eliminado (BLOCKER)**
| SEP-2575 | Final |
No hay necesidad de change notification cuando roots se piden on-demand.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-T8 — `resources/subscribe` / `resources/unsubscribe` eliminados (BLOCKER)**
| SEP-2575 | Final |
Reemplazados por `subscriptions/listen` con resourceSubscriptions.
Las suscripciones son inherentemente stateful — declaradas en `subscriptions/listen`.
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md

---

## 3. Autenticación y Autorización (OAuth)

**RULE MCP-A1 — Token passthrough prohibido (BLOCKER)**
| RFC9068 + Security Best Practices |
Un server MCP NO debe aceptar tokens que no fueron emitidos específicamente
para él y reenviarlos sin validación. Validar el claim `aud` (audience)
por cada token recibido. Token passthrough introduce:
- Security control circumvention (bypass rate limiting, monitoring)
- Accountability/audit trail issues
- Trust boundary issues
- Future compatibility risk
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-A2 — Validar audience claim (BLOCKER)**
| RFC9068 + Security Best Practices |
Cada token recibido debe tener el audience claim validado contra la identidad
del server MCP. Si el token no incluye al server MCP como audience → rechazar.
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-A3 — OAuth URL validation (BLOCKER)**
| Security Best Practices |
MCP clients DEBEN validar URLs de autorización:
- Solo permitir `http://` y `https://` para URLs de autorización
- Bloquear `javascript:`, `data:`, `file:`, `vbscript:` y esquemas peligrosos
- `http://` solo aceptable para loopback (localhost, 127.0.0.1, ::1) en dev
- Usar allowlist-based validation (no blocklist)
- NO usar shell commands (`cmd.exe`, `sh`, PowerShell) para abrir URLs
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-A4 — Confused Deputy Problem (BLOCKER)**
| Security Best Practices |
Cuando un MCP proxy usa client ID estático con un third-party auth server:
- Implementar per-client consent storage (registry de client_ids aprobados)
- Consent UI: mostrar nombre del client, scopes, redirect_uri, CSRF protection
- Consent cookie security: `__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Lax`
- Validar redirect_uri con exact string matching (no wildcards)
- OAuth state parameter: generar, almacenar post-consent, validar en callback, single-use
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-A5 — Per-client consent obligatorio (BLOCKER)**
| Security Best Practices |
MCP proxy servers DEBEN:
1. Mantener un registry de client_ids aprobados por usuario
2. Verificar el registry ANTES de iniciar flow de third-party auth
3. Mostrar consent page con información completa del client
4. Almacenar decisiones de consent de forma segura (server-side)
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-A6 — Scope minimization (WARNING)**
| Security Best Practices |
Implementar scope model progressive de least-privilege:
- Scope inicial mínimo (solo discovery/read operations)
- Elevation incremental via challenges `WWW-Authenticate`
- NO publicar todos los scopes en `scopes_supported` de una vez
- Evitar wildcards (`*`, `all`, `full-access`)
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-A7 — PKCE obligatorio (BLOCKER)**
| Authorization Security |
MCP clients DEBEN implementar PKCE:
- Usar `S256` code challenge method
- Verificar soporte PKCE via authorization server metadata
- Si `code_challenge_methods_supported` ausente → rechazar flow
Source: https://modelcontextprotocol.io/specification/draft/basic/authorization/security-considerations.md

**RULE MCP-A8 — Mix-Up Attack mitigation (BLOCKER)**
| Authorization Security |
Implementar Authorization Response Validation para evitar mix-up attacks
(RFC9207 Section 1). Bind response al authorization server original.
Source: https://modelcontextprotocol.io/specification/draft/basic/authorization/security-considerations.md

---

## 4. State Handle Security

**RULE MCP-H1 — State Handle Hijacking prevention (BLOCKER)**
| Security Best Practices |
MCP es stateless — no hay sessions a nivel de protocolo.
Servers que necesitan state spanning multiple requests deben:
- Generar handles con secure random number generators (no-deterministic)
- Evitar identificadores predecibles o secuenciales
- Expiring handles para reducir window de riesgo
- Bind handles server-side: usar `<user_id>:<handle>` donde user_id
  viene del token verificado, NO del client
- Rechazar handle presentado por cualquier principal diferente
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-H2 — Nunca tratar poseción de handle como auth (BLOCKER)**
| Security Best Practices |
MCP servers que implementan authorization DEBEN verificar todos los
inbound requests. La poseción de un state handle NO es authentication.
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

---

## 5. Input Validation y SSRF

**RULE MCP-I1 — SSRF Prevention (BLOCKER)**
| Security Best Practices |
MCP clients deployed en server DEBEN considerar SSRF risks al fetch
OAuth-related URLs (resource_metadata, authorization_servers, token_endpoint):
- Enforce HTTPS: rechazar `http://` excepto loopback en dev
- Block private IP ranges (RFC 9728 Section 7.7):
  - Private IPv4: `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`
  - Loopback: `127.0.0.0/8`, `::1` (excepto dev)
  - Link-local: `169.254.0.0/16` (cloud metadata endpoints)
  - Private IPv6: `fc00::/7`, `fe80::/10`
- NO implementar IP validation manualmente (encoding tricks)
- Validar redirect targets con las mismas restricciones
- Considerar egress proxies (Smokescreen, etc.)
- Prevenir DNS rebinding (TOCTOU): pin DNS resolution
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-I2 — URL validation para OAuth endpoints (BLOCKER)**
| Security Best Practices |
Validar URLs de OAuth metadata discovery:
- `resource_metadata` URL from `WWW-Authenticate` header
- `authorization_servers` URLs from Protected Resource Metadata
- `token_endpoint`, `authorization_endpoint` from Authorization Server Metadata
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-I3 — Content Security Policy para web clients (WARNING)**
| Security Best Practices |
Web-based MCP clients DEBEN implementar CSP headers:
- `script-src 'self'` para prevenir inline JS
- `default-src 'self'` para restringir resource loading
- `script-src 'nonce-<random>'` para contenido dinámico
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

---

## 6. Local Server Security (SEP-1024)

**RULE MCP-L1 — Consentimiento explícito obligatorio (BLOCKER)**
| SEP-1024 | Final |
MCP clients que soportan one-click local MCP server installation DEBEN:
1. Mostrar dialog de consentimiento con:
   - El comando exacto a ejecutar (sin truncar)
   - Todos los argumentos y parámetros
   - Advertencia clara de operación potencialmente peligrosa
2. Requerir aprobación explícita del usuario (button click, checkbox)
3. Proveer opción de cancelar
4. NO proceder si el consentimiento es denegado
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/1024-mcp-client-security-requirements-for-local-server-.md

**RULE MCP-L2 — Detección de comandos peligrosos (WARNING)**
| SEP-1024 | Final |
MCP clients DEBEN implementar checks adicionales:
- Highlight patterns peligrosos: `sudo`, `rm -rf`, operaciones de red,
  acceso a filesystem fuera de directorios esperados
- Warnings para acceso a locations sensibles (home dir, SSH keys, system dirs)
- Advertir que MCP servers corren con los mismos privileges que el client
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-L3 — Sandboxing para local servers (WARNING)**
| SEP-1024 | Final |
MCP clients DEBEN ejecutar local MCP servers en ambiente sandboxed:
- Restricted access a filesystem, network, y otros system resources
- Usar platform-appropriate sandboxing (containers, chroot, app sandboxes)
- Mantener sandboxing actualizado contra vulnerabilidades emergentes
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-L4 — stdio transport security in proxy (BLOCKER)**
| Security Best Practices |
En proxy architectures donde un proxy gestiona stdio connections:
- XSS → proxy auth token → arbitrary command execution (escalamiento)
- Implementar sandboxing/containerization para procesos spawnados
- Restringir filesystem access para MCP servers spawnados
- Loguear todo uso de stdio transport para security monitoring
- Validar y sanitizar todo input de MCP servers antes de procesar
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-L5 — Transport restrictions para local servers (WARNING)**
| Security Best Practices |
MCP servers para uso local DEBEN:
- Usar transport `stdio` para limitar access solo al MCP client
- Si se usa HTTP: requerir auth token, usar unix domain sockets o IPC
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

---

## 7. CryptoDuels Integration

CryptoDuels usa 3 MCP servers en su toolchain de desarrollo:

| Server | Propósito | Riesgo | Reglas aplicables |
|--------|-----------|--------|-------------------|
| `code-review-graph` | Graph analysis, impact review | Bajo (local, no network) | MCP-S1..6, MCP-H1..2 |
| `engram` | Persistent memory | Bajo (local SQLite) | MCP-S1..6, MCP-H1..2 |
| `railway` | Cloud deployment | Alto (RPC credentials) | MCP-S1..6, MCP-A1..8, MCP-I1..3 |

### Reglas específicas por server:

**code-review-graph** (local, file-system only):
- MCP-S1: Stateless — cada request autónoma, sin session state
- MCP-S3: `_meta` con protocolVersion y clientCapabilities
- MCP-H1: No maneja state handles de usuarios → N/A
- MCP-H2: No auth → N/A

**engram** (local, SQLite):
- MCP-S1: Stateless — cada request autónoma
- MCP-S3: `_meta` con protocolVersion y clientCapabilities
- MCP-H1: No state handles → N/A

**railway** (HTTP, cloud RPC):
- MCP-S1: Stateless — cada request autónoma
- MCP-I1: SSRF prevention — URLs de Railway API validadas
- MCP-I2: URL validation — solo `https://` para Railway endpoints
- MCP-A1: Token passthrough — validar audience claim en tokens Railway
- MCP-A2: Audience validation — tokens solo válidos para railway.mcp.server
- MCP-A7: PKCE — si Railway usa OAuth flows, verificar PKCE support
- MCP-A3: URL validation — bloquear esquemas peligrosos

### Checklist de integración CryptoDuels:

| # | Check | Server |
|---|-------|--------|
| 1 | Todos los MCP clients implementan stateless (sin initialize) | Todos |
| 2 | `server/discover` implementado en todos los servers | code-review-graph, engram, railway |
| 3 | `_meta` con protocolVersion en cada request | Todos |
| 4 | `MCP-Protocol-Version` header en requests HTTP | railway |
| 5 | OAuth tokens validados con audience claim | railway |
| 6 | PKCE implementado en OAuth flows | railway |
| 7 | SSRF prevention en HTTP requests externas | railway |
| 8 | URL validation — solo http/https, bloquear javascript:/data:/file: | railway |
| 9 | No token passthrough — validar cada token antes de usar | railway |
| 10 | Consentimiento explícito para instalación local de MCP servers | N/A (CryptoDuels no instala MCP servers localmente) |
| 11 | CSP headers en web-based MCP clients | N/A (ningun client web-based) |
| 12 | Scope minimization en OAuth scopes solicitados | railway |
| 13 | Mix-Up Attack mitigation con Authorization Response Validation | railway |
| 14 | Per-client consent storage para proxy scenarios | railway (si actúa como proxy) |

---

## 8. Ciclo de Vida de Features (SEP-2596)

**RULE MCP-F1 — Feature lifecycle: Active → Deprecated → Removed (WARNING)**
| SEP-2596 | Final |
Cada feature del spec MCP tiene un ciclo de vida definido:
- **Active**: parte del spec actual, implementar
- **Deprecated**: programada para eliminación, migrar antes de earliest removal
- **Removed**: eliminada del spec, no depender
- Ventana mínima de deprecación: 12 meses desde release del spec
- Expedited removal: 90 días para security risks con CVE publicado
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2596-spec-feature-lifecycle-and-deprecation.md

**RULE MCP-F2 — Verificar deprecaciones antes de adoptar features (WARNING)**
| SEP-2596 | Final |
Antes de adoptar una nueva feature MCP:
1. Verificar que no esté en estado Deprecated o Removed
2. Consultar el deprecated registry en docs
3. Verificar que el replacement feature esté Active
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2596-spec-feature-lifecycle-and-deprecation.md

**FEATURES DEPRECATED ACTUALES (al momento de SEP-2596 Final):**

| Feature | Reemplazo | Earliest Removal |
|---------|-----------|-----------------|
| HTTP+SSE transport | Streamable HTTP | 3 meses post-SEP-2596 Final |
| `includeContext: "thisServer"` / `"allServers"` | Omitir o usar `"none"` | Sigue Sampling (SEP-2577) |
| `roots/list` | MRTR `ListRootsRequest` | 1 año post-June 2026 |
| `sampling/createMessage` | Direct LLM API integration | 1 año post-June 2026 |
| `logging/setLevel` | `_meta` logLevel per-request | 1 año post-June 2026 |

Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2596-spec-feature-lifecycle-and-deprecation.md,
https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2577-deprecate-roots-sampling-and-logging.md

---

## 9. MCP Extensions — Superficie de Seguridad (2026-08-30)

Tres extensiones nuevas amplían la superficie de ataque de los MCP clients que CryptoDuels
ya opera (code-review-graph, engram, railway).

### 9.1 MCP Tasks Extension (`io.modelcontextprotocol/tasks`)

Ejecución asíncrona de tareas con polling, input mid-flight, y handles duraderos.
Capability negotiation: `io.modelcontextprotocol/tasks`.

**RULE MCP-X1 — Task IDs deben ser no-determinísticos (BLOCKER)**
| ext-tasks | Working Draft |
| Los task IDs generados por servers deben usar secure random (CSPRNG).
No usar timestamps, contadores, o cualquier valor predecible.
Aplica la misma regla que MCP-H1 para state handles.
Source: https://modelcontextprotocol.io/extensions/tasks/overview,
https://github.com/modelcontextprotocol/ext-tasks

**RULE MCP-X2 — Task polling requiere autenticación (BLOCKER)**
| ext-tasks + MCP-A1/A2 |
| Cada poll (`tasks/get`) es una request MCP independiente — debe incluir
token válido con audience claim validado. Polling sin autenticación
expone el estado de tareas a actores no autorizados.
Aplica MCP-A1 (no token passthrough) y MCP-A2 (audience validation).
Source: https://modelcontextprotocol.io/extensions/tasks/overview

**RULE MCP-X3 — `tasks/cancel` es best-effort (WARNING)**
| ext-tasks |
| El servidor puede ignorar `tasks/cancel`. Un client NO puede asumir
que la cancelación fue efectiva. Para CryptoDuels Railway deployments:
- Verificar estado de la tarea tras cancelación (`tasks/get`)
- No liberar recursos locales basándose solo en `tasks/cancel`
- Implementar timeout propio como fallback
Source: https://modelcontextprotocol.io/extensions/tasks/overview

**RULE MCP-X4 — Task states: no asumir estado final (WARNING)**
| ext-tasks |
| Estados posibles: `working`, `input_required`, `completed`, `failed`, `cancelled`.
- `input_required`: server necesita input del client — polling sin input
  es un waste de resources y potencial DoS
- `cancelled`: el server confirmó cancelación — vs ignorar `tasks/cancel`
- `failed`: puede contener información sensible en error messages
Source: https://modelcontextprotocol.io/extensions/tasks/overview

**CryptoDuels impacto:**
- **Railway deployments**: deploy es una task de larga duración. Cada poll a Railway MCP
  debe incluir token autenticado (MCP-A1/A2). Cancelar un deploy requiere verificar
  estado post-cancel (MCP-X3).
- **Wallet operations (human-in-the-loop)**: operaciones que requieren input del usuario
  (approve USDC, SIWE sign) pueden modelarse como tasks con estado `input_required`.
  El task ID debe ser no-determinístico (MCP-X1).

### 9.2 Skills over MCP (Working Group)

Instrucciones estructuradas para workflows de agentes, descubiertas y consumidas vía MCP.

**RULE MCP-X5 — Skill content es trusted input (BLOCKER)**
| Skills over MCP WG |
| Skills descubiertas via MCP pueden contener instrucciones que el agent
ejecuta. Si una skill viene de un source no verificado:
- Nunca auto-ejecutar contenido de skills descubiertas dinámicamente
- Requerir approval explícita antes de cargar skills nuevas
- Aplicar mismo modelo de consentimiento que SEP-1024 para local servers
- Las skills ya instaladas en `.opencode/skills/` son trusted (local filesystem)
Source: https://modelcontextprotocol.io/community/working-groups/skills-over-mcp

**CryptoDuels impacto:**
CryptoDuels ya carga skills desde `.opencode/skills/` (filesystem local = trusted).
El riesgo surge si en el futuro se descubren skills via MCP remoto: aplicar MCP-X5
antes de auto-invocar cualquier skill no-local.

### 9.3 MCP Apps Extension

Elementos UI interactivos (charts, forms, video players) renderizados inline.

**RULE MCP-X6 — Apps content requiere sanitización (WARNING)**
| MCP Apps Extension |
| MCP Apps renderiza contenido interactivo dentro del client.
- Validar que el contenido.apps no contenga scripts inline
- CSP restrictions aplican (ya cubierto por MCP-I3 para web clients)
- En contextos no-web (CLI agents): riesgo de UI redress / phishing
Source: https://modelcontextprotocol.io/extensions/apps/overview

**CryptoDuels impacto:**
CryptoDuels no opera MCP clients web-based (verificado en sección 7).
MCP Apps es de bajo riesgo actual, pero relevante si se adopta un web UI
para MCP en el futuro.

---

## 10. Checklist de Seguridad

| ID | Regla | Severidad | Verificable |
|----|-------|-----------|-------------|
| G1 | No handshake `initialize` — protocolo stateless | BLOCKER | Sí — verificar que no se llame `initialize` |
| G2 | `server/discover` implementado en todos los servers | BLOCKER | Sí — verificar existencia del RPC |
| G3 | `_meta` con protocolVersion y clientCapabilities en cada request | BLOCKER | Sí — verificar estructura de cada request |
| G4 | Header `MCP-Protocol-Version` coincide con `_meta` en HTTP | BLOCKER | Sí — comparar header vs body |
| G5 | Token audience validation — cada token verificado | BLOCKER | Sí — verificar claim `aud` en tokens |
| G6 | No token passthrough — tokens no reenviados sin validación | BLOCKER | Sí — verificar que no se forward tokens |
| G7 | OAuth URL validation — solo http/https, bloquear javascript:/data:/file: | BLOCKER | Sí — verificar URL scheme |
| G8 | No shell commands para abrir URLs OAuth | BLOCKER | Sí — verificar implementación |
| G9 | Per-client consent storage para proxy scenarios | BLOCKER | Sí — verificar registry de consent |
| G10 | State handle: non-deterministic + user binding | BLOCKER | Sí — verificar random generation + user_id:key |
| G11 | SSRF prevention: HTTPS required, private IPs blocked | BLOCKER | Sí — verificar URL validation |
| G12 | CSP headers en web-based MCP clients | WARNING | Sí — verificar headers HTTP |
| G13 | Consentimiento explícito para local MCP server installation | BLOCKER | Sí — verificar dialog de consentimiento |
| G14 | Sandboxing para local MCP servers | WARNING | Sí — verificar sandbox config |
| G15 | stdio transport security en proxy scenarios | BLOCKER | Sí — verificar proxy config |
| G16 | PKCE obligatorio con S256 code challenge | BLOCKER | Sí — verificar OAuth flow |
| G17 | Mix-Up Attack mitigation con Authorization Response Validation | BLOCKER | Sí — verificar bind response |
| G18 | Scope minimization — progressive least-privilege | WARNING | Sí — verificar scopes solicitados |
| G19 | Feature lifecycle check — verificar deprecaciones antes de adoptar | WARNING | Sí — verificar contra deprecated registry |
| G20 | No usar features deprecated (ping, roots/list, sampling, logging/setLevel) | BLOCKER | Sí — verificar RPC calls |
| G21 | No usar HTTP+SSE transport — migrar a Streamable HTTP | BLOCKER | Sí — verificar transport |
| G22 | No usar `resources/subscribe` — usar `subscriptions/listen` | BLOCKER | Sí — verificar RPC calls |
| G23 | No usar `initialize` / `notifications/initialized` | BLOCKER | Sí — verificar lifecycle |
| G24 | No usar `ping` en ninguna dirección | BLOCKER | Sí — verificar RPC calls |
| G25 | No usar `logging/setLevel` — usar `_meta` logLevel | BLOCKER | Sí — verificar RPC calls |
| G26 | Task IDs no-determinísticos (CSPRNG) | BLOCKER | Sí — verificar generación de IDs en ext-tasks |
| G27 | Task polling requiere token autenticado con audience claim | BLOCKER | Sí — verificar auth en cada tasks/get |
| G28 | `tasks/cancel` no asumido como efectivo — verificar estado post-cancel | WARNING | Sí — verificar tasks/get tras cancel |
| G29 | Skill content de MCP remoto: approval antes de auto-ejecutar | BLOCKER | Sí — verificar que skills MCP remotas no se auto-ejecutan |
| G30 | MCP Apps content sanitizado en web clients | WARNING | Sí — verificar CSP + sanitización |

---

## 11. References

### Especificación Principal
- **MCP Specification (2026-07-28)**: https://modelcontextprotocol.io/specification/2026-07-28/index.md
- **MCP Specification (draft)**: https://modelcontextprotocol.io/specification/draft/index.md
- **Transports**: https://modelcontextprotocol.io/specification/draft/basic/transports/index.md
- **Streamable HTTP**: https://modelcontextprotocol.io/specification/draft/basic/transports/streamable-http.md
- **Authorization Security**: https://modelcontextprotocol.io/specification/draft/basic/authorization/security-considerations.md

### SEPs (Specification Enhancement Proposals)
- **SEP-2575: Make MCP Stateless**: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md
- **SEP-1024: MCP Client Security Requirements for Local Server Installation**: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/1024-mcp-client-security-requirements-for-local-server-.md
- **SEP-2577: Deprecate Roots, Sampling, and Logging**: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2577-deprecate-roots-sampling-and-logging.md
- **SEP-2596: Specification Feature Lifecycle and Deprecation Policy**: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2596-spec-feature-lifecycle-and-deprecation.md

### Security Documentation
- **Security Best Practices**: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md
- **Security Best Practices (draft)**: https://modelcontextprotocol.io/docs/draft/tutorials/security/security_best_practices.md
- **Authorization Security Considerations**: https://modelcontextprotocol.io/specification/draft/basic/authorization/security-considerations.md

### RFCs y Estándares
- **RFC 9068: Resource Indicators for OAuth 2.0**: https://www.rfc-editor.org/rfc/rfc9068.html
- **RFC 9207: OAuth 2.0 Mix-Up Attacks**: https://datatracker.ietf.org/doc/html/rfc9207
- **RFC 9728: OAuth 2.0 Security Best Practices**: https://datatracker.ietf.org/doc/html/rfc9728
- **OAuth 2.1 Security Considerations**: https://datatracker.ietf.org/doc/html/draft-ietf-oauth-v2-1-13#section-7.1
- **OWASP SSRF Prevention Cheat Sheet**: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html

### Otros
- **SEP Guidelines**: https://modelcontextprotocol.io/community/sep-guidelines.md
- **MCP Security Interest Group**: https://modelcontextprotocol.io/community/interest-groups/security.md
- **MCP Security Policy**: https://modelcontextprotocol.io/community/security.md

### MCP Extensions (nuevas desde 2026-08)
- **MCP Tasks Extension**: https://modelcontextprotocol.io/extensions/tasks/overview
- **MCP Tasks GitHub**: https://github.com/modelcontextprotocol/ext-tasks
- **Skills over MCP Working Group**: https://modelcontextprotocol.io/community/working-groups/skills-over-mcp
- **MCP Apps Extension**: https://modelcontextprotocol.io/extensions/apps/overview

---

## Decision Tree

```
MCP server integration          → MCP-S1..6, MCP-T1..8, MCP-H1..2
MCP client (HTTP transport)     → MCP-S1..6, MCP-T1..8, MCP-I1..3, MCP-A3
MCP client (OAuth flows)        → MCP-A1..8, MCP-I1..3, MCP-A3
Local MCP server installation   → MCP-L1..5, MCP-S1..6
State handle usage              → MCP-H1..2
SSRF prevention                 → MCP-I1..3
Token validation                → MCP-A1..2, MCP-A7..8
Feature adoption                → MCP-F1..2, MCP-T1..8
MCP Tasks (async execution)     → MCP-X1..4, MCP-A1..2, MCP-H1
Skills over MCP                 → MCP-X5, MCP-L1..5
MCP Apps (interactive UI)       → MCP-X6, MCP-I3
CryptoDuels MCP servers         → Sección 7 (integration rules)
```

## Anti-Patterns

| Anti-pattern | Riesgo | Reemplazo |
|-------------|--------|-----------|
| `initialize` handshake | Stateful, no escala | `server/discover` + per-request `_meta` |
| `ping` RPC | Eliminado en ambas direcciones | Transport-level health checks |
| `logging/setLevel` RPC | Eliminado | `_meta.logLevel` per-request |
| `roots/list` RPC | Deprecated | MRTR `ListRootsRequest` |
| `sampling/createMessage` | Deprecated | Direct LLM API integration |
| `resources/subscribe` | Eliminado | `subscriptions/listen` |
| `resources/unsubscribe` | Eliminado | `subscriptions/listen` |
| Token passthrough | Forbidden | Validate audience claim |
| `javascript:` URL | XSS + RCE | URL scheme validation |
| `data:` URL | XSS + RCE | URL scheme validation |
| `file:` URL | Data exfiltration | URL scheme validation |
| Shell command to open URL | RCE | Platform-specific non-shell URL opener |
| Private IP access | SSRF | Block private IP ranges |
| Predictable state handles | Hijacking | Non-deterministic + user binding |
| No per-client consent | Confused deputy | Consent storage + UI |
| HTTP+SSE transport | Deprecated | Streamable HTTP |
| No PKCE | Auth code interception | S256 code challenge |
| Broad OAuth scopes | Expanded blast radius | Progressive least-privilege |
| Task polling sin auth | State leak | Token con audience claim en cada poll |
| `tasks/cancel` → asumir efecto | Resource leak | Verificar estado post-cancel con `tasks/get` |
| Auto-ejecutar skills MCP remotas | Prompt injection | Approval explícita antes de cargar |
| Predictable task IDs | Hijacking | CSPRNG (misma regla que MCP-H1) |