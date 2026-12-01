---

name: mcp-security
description: >-
  Seguridad del Protocolo Model Context Protocol (MCP) para CryptoDuels.
  Cobertura: protocolo stateless (SEP-2575), transporte, OAuth 2.1,
  state handles, SSRF, URL validation, consentimiento local (SEP-1024),
  ciclo de vida de features (SEP-2596), extensiones (SEP-2663, SEP-2640),
  MRTR, CIMD, Elicitation, estadísticas de seguridad y CVEs 2026,
  deprecaciones (SEP-2577), SEP-2243 (Mcp-Method/Mcp-Name), hardening
  de OAuth 2026-07-28, advisories del SDK MCP (GHSA-46jr-4wx8-v453,
  GHSA-w2fm-25vw-vh7f), OWASP GenAI 2026, Securing Agentic V2.
  Triggers: MCP, stateless, server/discover, OAuth, SSRF, stdio,
  consent, state handle, token passthrough, deprecation, SEP-2575,
  SEP-1024, SEP-2596, SEP-2577, SEP-2663, SEP-2640, SEP-2243,
  Mcp-Method, Mcp-Name, security best practices, MRTR, CIMD, OWASP,
  OWASP GenAI, Deadbugz, CVE.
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
    - "**/codegraph*"
  priority: 80
  verified: "2026-12-01"
  updated: "2026-12-01"
  mcp_spec: "2026-07-28"

---

# Seguridad MCP — CryptoDuels

> Reglas basadas en las especificaciones oficiales de MCP y los SEPs aprobados.
> Cada regla tiene fuente primaria verificable (URL).
>
> **Vigencia del spec (verificado 2026-12-01):** 2026-07-28 sigue siendo la
> revisión vigente publicada; no hay revisión posterior (el repo
> modelcontextprotocol/specification solo ha tenido mantenimiento desde 12-nov-2026).
> La release del 2026-07-28 contiene breaking changes (RC cerrada 21-may-2026).
> Sources: https://modelcontextprotocol.io/specification/2026-07-28/changelog,
> https://blog.modelcontextprotocol.io/posts/2026-07-28-release-candidate/

---

## 1. Protocolo Stateless (SEP-2575)

### MRTR (Multi Round-Trip Requests)

**RULE MCP-S7 — Server-initiated requests eliminadas (BLOCKER)**
| SEP-2575 + MRTR | Working Draft |
Server-initiated requests ya no son soportadas en el spec actual.
Han sido reemplazadas por MRTR (Multi Round-Trip Requests), que permite
al server solicitar recursos adicionales de manera controlada y stateless.
Las server-to-client requests solo son válidas DURANTE el procesamiento de un
request del client (SEP-2322; SEP-2260 obligatorio) y deben incluir
`InputRequiredResult` con `resultType` obligatorio.
- No implementar endpoints de server-initiated
- Usar MRTR pattern para requests con dependencias multi-paso
- Cada round-trip debe ser autónomo y autocontenido
Source: https://modelcontextprotocol.io/specification/2026-07-28

### Elicitation como única client feature activa

**RULE MCP-S8 — Elicitation como única client feature (INFO)**
| Working Draft |
Elicitation es ahora la única client feature activa. Todas las demás
features client-side han sido removidas o movidas a extensiones.
Verificar que el client solo declare Elicitation como capability
adicional a las básicas.
Source: https://modelcontextprotocol.io/specification/2026-07-28

### ttlMs y cacheScope en respuestas

**RULE MCP-S9 — ttlMs y cacheScope en resultados (INFO)**
| Working Draft |
Campos `ttlMs` (Time To Live in milliseconds) y `cacheScope` son nuevos
en los resultados de resources/list, resources/read, tools/list, prompts/list.
- `ttlMs`: indica cuánto tiempo el cliente puede cachear el resultado
- `cacheScope`: define si el resultado es `public` (reutilizable entre
  clientes) o `private` (solo ese servidor). Los valores `server`/`global`
  fueron reemplazados por `public`/`private` en SEP-2549 (CacheableResult).
  Nunca usar `server` o `global` — no son valores válidos.
- Clientes DEBEN respetar `ttlMs` al cachear respuestas
Source: https://modelcontextprotocol.io/specification/2026-07-28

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
- `io.modelcontextprotocol/logLevel` (opcional — reemplaza el RPC
  `logging/setLevel` eliminado)
  - SEP-414 (OpenTelemetry): propagar trazas via `_meta` keys:
    `traceparent`, `tracestate`, `baggage` (standard OTel headers)
Una request con campos requeridos faltantes es malformed → `-32602` Invalid
Params. La especificación reservó `-32020` a `-32099` para errores
implementation-defined y `-32000` a `-32019` para errores reservados por la spec
(SEP-2243 / SEP-2106). El error `resource-not-found` cambió de `-32002` a
`-32602` (Invalid Params) en revisiones posteriores.
Source: https://modelcontextprotocol.io/specification/2026-07-28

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
Nota: `tools/list` retorna herramientas en orden determinista (SEP-2106),
permitiendo cache LLM determinista. El orden no debe depender de insert-order.
Source: https://modelcontextprotocol.io/specification/2026-07-28/deprecated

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

**RULE MCP-T9 — Headers `Mcp-Method`/`Mcp-Name` en POST Streamable HTTP (BLOCKER)**
| SEP-2243 | Final |
En Streamable HTTP, cada POST debe incluir los headers `Mcp-Method` y
`Mcp-Name` (SEP-2243) — permiten inspeccionar el request sin parsear el body
(rate limiting, WAF, logging). Servers que validen el método a nivel de
transporte lo hacen contra estos headers, no contra el payload JSON.
Source: https://modelcontextprotocol.io/specification/2026-07-28/changelog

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

## 4. OAuth 2.1 Authentication (CryptoDuels)

**RULE MCP-A9 — Protected Resource Metadata (PRM) — RFC 9728 (BLOCKER)**
| OAuth 2.1 + RFC 9728 | Working Draft |
OAuth 2.1 requiere que los servers remotos implementen PRM para discovery
de capacidades de protección de recursos. El PRM se accede via el header
`Resource-Metadata-Description` o la URL del resource itself.
- Implementar PRM fetching y caching con respeto a `ttlMs`
- Validar que el servidor tenga `authorization_details_types_supported`
  para scopes de tipo `mcp`
- Usar PRM metadata para derivar endpoints de token y resource server
Source: https://www.ietf.org/rfc/rfc9728.txt

**RULE MCP-A10 — Resource Parameter (RFC 8707) (BLOCKER)**
| OAuth 2.1 + RFC 8707 | Working Draft |
El resource parameter permite al client especificar el recurso objetivo
en la request de autorización y token.
- Incluir `resource` parameter en request de autorización (RFC 8707)
- Validar que el token devuelto corresponde al recurso solicitado
- Usar `authorization_details` para scopes con resource binding
Source: https://www.ietf.org/rfc/rfc8707.txt

**RULE MCP-A11 — Iss Validation (RFC 9207) (BLOCKER)**
| OAuth 2.1 + RFC 9207 | Working Draft |
El issuer del token de acceso debe ser validado contra el expected issuer
del authorization server. Esto previene mix-up attacks.
- Validar `iss` claim en tokens contra el issuer esperado
- Soportar `iss` en `authorization_response` (RFC 9207 Section 3.3)
- Comparar contra metadata del authorization server (no confiar en el client)
Source: https://www.ietf.org/rfc/rfc9207.txt

**RULE MCP-A12 — CIMD reemplaza DCR (RFC 7591) (WARNING)**
| OAuth 2.1 + CIMD | Working Draft |
Dynamic Client Registration (DCR, RFC 7591) está deprecated en OAuth 2.1.
Reemplazado por CIMD (Client ID Metadata Documents) que proporciona
metadata estática pre-registrada de clients.
- NO implementar DCR registration endpoints
- Usar CIMD para pre-registrar client metadata
- CIMD: client metadata se distribuye via HTTPS endpoint fijo
- DCR (RFC 7591) queda formalmente deprecado; earliest removal: primera
  revision release on o después de 2027-07-28
  (Sep-2577: Deprecations, official deprecation page).

**RULE MCP-A13 — Hardening de OAuth de la release 2026-07-28 (BLOCKER)**
| Authorization Security |
La release 2026-07-28 endureció la capa OAuth vía 6 SEPs:
- Validar el claim `iss` contra el authorization server esperado es MUST para
  el client (SEP-2468) — refuerza MCP-A11; mix-up attacks y auth servers
  falsos quedan bloqueados en la validación del token.
- Los credentials se ligan a su issuer (SEP-2352): un client credential
  registrado en un issuer NO puede usarse contra otro.
- `application_type` es parte de la metadata de client registration (SEP-837).
CryptoDuels: solo aplica si reintroduce OAuth 2.1 remoto hacia MCP servers;
los servers actuales (engram, codegraph) son locales y no autenticados.
Source: https://blog.modelcontextprotocol.io/posts/2026-07-28-release-candidate/

Source: https://modelcontextprotocol.io/specification/2026-07-28/deprecated

---

## 5. State Handle Security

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

## 6. Input Validation y SSRF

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

## 7. Local Server Security (SEP-1024)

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

### Local Server Security (SEP-1024)

Los MCP servers de CryptoDuels corren localmente (stdio). El threat model
oficial de security local incluye:

- **Provenance**: verificar que el server viene de una fuente confiable
- **Tool poisoning (rug pull)**: un server puede exponer tools maliciosas
- **Contención por contenedor**: ejecutar en entorno restringido
- **Aislamiento de credenciales**: tokens y keys no deben filtrarse
- **Egress filtering**: prevenir data exfiltration via HTTP
- **Gestión de flota**: actualizar y rotar servers periódicamente

Guía oficial: https://modelcontextprotocol.io/docs/draft/tutorials/security/local-server-security

## 8. CryptoDuels Integration

CryptoDuels usa 3 MCP servers en su toolchain de desarrollo
(verificado 2026-12-01: ninguno está en el workspace pnpm principal — ni en
`pnpm-workspace.yaml` ni en `packages/shared` — son dependencias de tooling
de agentes, no de `apps/` ni `contracts/`):

| Server | Propósito | Riesgo | Reglas aplicables |
|--------|-----------|--------|-------------------|
| `codegraph` | Graph analysis, impact review | Bajo (local, no network) | MCP-S1..9, MCP-H1..2 |
| `engram` | Persistent memory | Bajo (local SQLite) | MCP-S1..9, MCP-H1..2 |
| `railway` | Cloud deployment | Alto (RPC credentials) | MCP-S1..9, MCP-A1..12, MCP-I1..3 |

### Reglas específicas por server:

**codegraph** (local, file-system only):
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
- MCP-A9: PRM — si Railway implementa OAuth 2.1 con PRM, fetch y validar
- MCP-A10: Resource parameter — incluir `resource` en requests de autorización

### Checklist de integración CryptoDuels:

| # | Check | Server |
|---|-------|--------|
| 1 | Todos los MCP clients implementan stateless (sin initialize) | Todos |
| 2 | `server/discover` implementado en todos los servers | codegraph, engram, railway |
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
| 15 | PRM fetching y caching con `ttlMs` | railway (OAuth 2.1) |
| 16 | Resource parameter en authorization requests | railway (OAuth 2.1) |
| 17 | Issuer validation en tokens de acceso | railway (OAuth 2.1) |
| 18 | No DCR registration — usar CIMD pre-registrado | railway (OAuth 2.1) |

---

## 8.5. Nota de vulnerabilidades

**GHSA-7fx6-5m9f-89wg** — "Shell command injection in manual SEP lifecycle workflow"
(Alta, publicado 2026-08-23). Afecta al flujo manual de gestión de SEPs en el
repositorio de la especificación, **no** al runtime de los MCP servers de
CryptoDuels. Sin impacto en los servers locales (engram, codegraph, railway).

## 9. Advisories del SDK MCP (verificados 2026-12-01 en GitHub Advisory API)

Aplicabilidad: CryptoDuels **no implementa servers MCP en producción** y
ningún `package.json` del workspace principal (`pnpm-workspace.yaml`:
`specs`, `apps/*`, `packages/*`, `contracts`, `subgraph`) depende de
`@modelcontextprotocol/sdk`. El SDK sí aparece fijado en un workspace de
tooling separado (`.deepsec/package.json` → `"@modelcontextprotocol/sdk":
"1.32.0"`, fuera del workspace principal, pnpm 9.15.0). Los advisories son
por tanto **vigilancia de ecosistema**, no vulnerabilidad activa del stack.
Si reintroduce el SDK, estas líneas de fix se convierten en requirement.

| GHSA | Afecta | Riesgo | Fix | Fuente |
|------|--------|--------|-----|--------|
| GHSA-46jr-4wx8-v453 (CVE-2026-111768) | `@modelcontextprotocol/sdk` 1.3.0–1.31.0; `@modelcontextprotocol/server` 2.0.0–2.2.0 (High, CVSS 7.5, publicado 2026-10-20) | DoS por agotamiento de memoria: arrays/keys de tool input sin límite; una sola request bajo el body-limit de 4 MiB exhausta el heap. Solo HTTP, no stdio. | 1.x: `@modelcontextprotocol/sdk` ≥1.32.0 · 2.x: `@modelcontextprotocol/server` ≥2.3.0. El fix añade controles **off por defecto**: `maxToolInputElements` en `McpServer` + `maxRequestBodySize` en el transport — actualizar sin activarlos no cambia nada. | https://github.com/advisories/GHSA-46jr-4wx8-v453 |
| GHSA-w2fm-25vw-vh7f (CVE-2026-25536) | `mcp-handler` <1.1.0 como consumer de `@modelcontextprotocol/sdk` <1.26.0 (High, CVSS 7.1, publicado 2026-04-01) | Race condition: reuso de un transport stateless (`StreamableHTTPServerTransport`) comparte auth context y resultados de tools entre sesiones concurrentes. Directamente vinculado al diseño stateless 2026-07-28: el stateless exige construir un transport per-request, nunca reusarlo entre clients. | `mcp-handler` ≥1.1.0 (que exige SDK ≥1.26.0). Lección de diseño: un transport stateless NO es reutilizable entre sesiones concurrentes. | https://github.com/advisories/GHSA-w2fm-25vw-vh7f |

**CVE no confirmado (omitido):** la familia de investigación citó un advisory
"el OAuth client del SDK permitía al server elegir el authorization server que
recibía las credenciales" (fix sdk 1.31.0 / client 2.2.0, 6-oct-2026). No se
localizó su GHSA en la GitHub Advisory API el 2026-12-01 (ni por fecha de
publicación ni por búsqueda de CVE); omitido por anti-hallucination hasta
confirmar el ID en github.com/advisories.

### Señales de amenaza del ecosistema (sin fuente primaria — no citables)

Estadísticas del vendor Bonfy (path traversal 82%, command injection 43%,
SSRF 36.7% en servers MCP) y CVEs de servers de terceros (Confluence MCP tool,
RufRoot bridge, redirección SSRF enterprise) reportados por vendors:
**omitidos como hechos**; se mantienen solo las reglas MCP-O1/MCP-O2 de
monitoreo que derivan de ellos. Un CVE solo entra en esta skill cuando se
confirma en https://github.com/advisories con package, ranges afectados y fix.

---

## 10. Attack Vectors Specific to MCP

**RULE MCP-V1 — SSRF via OAuth metadata discovery (BLOCKER)**
| Security Best Practices |
OAuth metadata discovery endpoints (resource_metadata, authorization_servers,
token_endpoint) son vectores de SSRF si no se validan las URLs de destino.
- Validar cada URL antes de hacer request (MCP-I1, MCP-I2)
- Usar allowlist de domains conocidos (RFC 9728)
- Prevenir redirects que apunten a IPs privadas o metadata endpoints
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-V2 — State handle hijacking (BLOCKER)**
| Security Best Practices |
MCP es stateless — no hay sessions a nivel de protocolo.
Un attacker que adivine o replique un state handle puede:
- Acceder al contexto del usuario autenticado
- Ejecutar requests como el usuario legítimo
- Robar data sensible del server
Prevención: binds de handle con user_id verificado (MCP-H1),
handles con secure random, y expiración (MCP-H2).
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-V3 — Confused deputy problem in proxy (BLOCKER)**
| Security Best Practices |
Cuando un MCP proxy usa un client ID estático con un third-party auth server:
- El auth server no distingue entre proxies legítimos
- Un attacker puede impersonar el proxy client ID
- Resulta en acceso no autorizado a recursos protegidos
Prevención: per-client consent storage (MCP-A4, MCP-A5).
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-V4 — Mix-up attacks (BLOCKER)**
| Authorization Security |
Un attacker controla el auth server y responde a requests de
diferentes clients con tokens de otros clients.
- Bind response al auth server original (MCP-A8, RFC 9207)
- Validar `iss` claim del issuer del token (MCP-A11)
- Usar `iss` parameter en authorization_response
Source: https://modelcontextprotocol.io/specification/draft/basic/authorization/security-considerations.md

---

## 11. Operational Security

**RULE MCP-O1 — Deadbugz campaign monitoring (WARNING)**
| Threat Intelligence |
Sept 2026: campaña "Deadbugz" reportada (vendors; cifra no verificada en fuente
primaria) — PRs con MCP servers maliciosos en repos públicos.
- Monitorear PRs que añadan `mcp*` filePatterns o dependencias MCP nuevas
- Revisar los servers MCP que se integran (código fuente, comportamiento de red)
- Validar que los servers no envíen data a endpoints externos no autorizados
- Auditar dependencias de los MCP servers contra known malicious packages
Source: https://blog.bonfy.ai/mcp-security-statistics-2026-what-the-vulnerability-data-reveals-about-ai-agent-risk (señal de vendor — no fuente primaria)

**RULE MCP-O2 — Monitorear tool metadata changes after approval (WARNING)**
| Security Best Practices |
Los tools de MCP servers pueden cambiar metadata (description, parameters, schema)
después de ser aprobados. Un attacker puede:
- Modificar la descripción del tool para engañar al developer
- Cambiar parámetros para introducir comandos peligrosos
- Añadir properties que expongan sensitive data
- Monitorear diff de tool metadata en actualizaciones de MCP servers
- Re-aprobar tools que cambien su metadata significativa
Source: https://blog.bonfy.ai/mcp-security-statistics-2026-what-the-vulnerability-data-reveals-about-ai-agent-risk (señal de vendor — no fuente primaria; la regla de monitoreo es práctica de higiene, no claim verificado)

**RULE MCP-O3 — Per-client consent obligatorio en proxy scenarios (BLOCKER)**
| Security Best Practices |
En entornos multi-tenant o proxy:
- Cada client DEBE tener su propio consent granular
- No compartir consent entre clients independientes
- Registrar timestamp, IP, user_agent de cada consentimiento
- Permitir revocación de consent con validación del requestor
Source: https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md

**RULE MCP-O4 — SDK v1 → v2 migration (BLOCKER)**
| SDK Migration |
El MCP SDK v1.x ya no recibe updates — soporte hasta 2025-11-25.
Migrar a SDK v2 para recibir security updates y nuevas features.
- Verificar que todas las implementaciones MCP usen SDK v2+
- No confiar en SDK v1.x en producción — sin security patches
- Actualizar dependencias de MCP SDK en package.json/pnpm-lock
Source: https://modelcontextprotocol.io/specification/2026-07-28

**RULE MCP-O5 — OWASP GenAI: Securing Agentic Applications V2 (WARNING)**
| OWASP GenAI | Nov 2026 |
OWASP GenAI publico "Securing Agentic Applications V2" (10-nov-2026) — guia
practica para diseno, desarrollo, despliegue y seguridad de agentes AI.
CryptoDuels: los agentes Pi que usan MCP son "agentic applications" — aplica
las recomendaciones de defense-in-depth para la cadena de herramientas.
Source: https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/ (lista de
recursos OWASP GenAI)

**RULE MCP-O6 — OWASP GenAI LLM Top 10 2026 (INFO)**
| OWASP GenAI | edicion 2026, publicada 2026-08-03 |
Edicion vigente: 2026 — metodologia contrastada contra 6.639 incidentes.
`Excessive Agency` sube de #6 a #3 y el catalogo mapea al OWASP Top 10 for
Agentic Applications. Las paginas individuales de riesgos siguen publicadas con
identificadores 2025 (LLM01:2025, ...): cita la edicion 2026 para el catalogo y
los identificadores 2025 solo al enlazar una pagina concreta.
Source: https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/

**OWASP GenAI Data Security Best Practices v2** — es ahora una serie de 12
partes (Part 1 ~oct-2026, Part 2 16-nov-2026, Part 3 24-nov-2026) mas
"Risks and Mitigations 2026 v1.0".
Source: https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part1/

---

## 12. Ciclo de Vida de Features (SEP-2596)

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
| DCR (RFC 7591) | CIMD (SEP-2596, release 2026-07-28) | ≥12 meses; earliest removal primera revision ≥2027-07-28 (SEP-2577) |
| HTTP+SSE (re-clasificación) | Streamable HTTP | SEP-2596 lo depreca formalmente en 2026-07-28 (antes: 3 meses post-Final) |

Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2596-spec-feature-lifecycle-and-deprecation.md,
https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2577-deprecate-roots-sampling-and-logging.md

---

## 13. Extensiones MCP Verificadas (2026)

**RULE MCP-E1 — SEP-2663 Tasks Extension (WARNING)**
| SEP-2663 | Final |
Tasks extension permite operaciones asíncronas. Si un MCP server implementa tasks:
Nota (2026-12-01): Tasks y MCP Apps son extensiones first-class declaradas en la
release 2026-07-28, no features core del spec:
Source: https://blog.modelcontextprotocol.io/posts/2026-07-28-release-candidate/
- `task/id` debe ser no-deterministico y aleatorio (secure random)
- Task polling requiere autenticación previa (MCP-A1, MCP-A2)
- `tasks/cancel` es best-effort — no garantizar cancelación
- No asumir estado final de task sin confirmación expl
CryptoDuels: `engram` (memory) y `codegraph` (analysis) son locales, no exponen tasks
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2663-tasks-extension.md

**RULE MCP-E2 — SEP-2640 Skills Extension (WARNING)**
| SEP-2640 | Final |
Skills extension introduce `skill://` URIs. Un MCP server puede exponer skills via:
- `skill://skill-id/version/path` — URIs con versión explícita
- El contenido de skill es trusted input — validar fuente
CryptoDuels: carga skills desde `.pi/skills/` (filesystem local), no via `skill://` URIs
- Si se adoptan `skill://` URIs en el futuro: validar que el source es de confianza
Source: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2640-skills-extension.md

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/9-mcp-extensions-superficie-de-seguridad.md`](references/9-mcp-extensions-superficie-de-seguridad.md): 9. MCP Extensions — Superficie de Seguridad (2026-08-30), 10. Checklist de Seguridad, 11. References, Decision Tree, Anti-Patterns.
