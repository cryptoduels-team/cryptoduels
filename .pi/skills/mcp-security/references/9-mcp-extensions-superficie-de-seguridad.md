# mcp-security — material de referencia

## 9. MCP Extensions — Superficie de Seguridad (2026-08-30)

Tres extensiones nuevas amplían la superficie de ataque de los MCP clients que CryptoDuels
ya opera (codegraph, engram, railway).

### 9.1 MCP Tasks Extension (`io.modelcontextprotocol/tasks`)

Ejecución asíncrona de tareas con polling, input mid-flight, y handles duraderos.
Capability negotiation: `io.modelcontextprotocol/tasks`.
Nota (2026-12-01): Tasks es una extensión first-class declarada en la release
2026-07-28, no una feature core del spec:
Source: https://blog.modelcontextprotocol.io/posts/2026-07-28-release-candidate/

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
- Las skills ya instaladas en `.pi/skills/` son trusted (local filesystem)
Source: https://modelcontextprotocol.io/community/working-groups/skills-over-mcp

**CryptoDuels impacto:**
CryptoDuels ya carga skills desde `.pi/skills/` (filesystem local = trusted).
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

### Release 2026-07-28 (changelog + RC)
- **Changelog 2026-07-28**: https://modelcontextprotocol.io/specification/2026-07-28/changelog
- **Release candidate blog (breaking changes, RC cerrada 2026-05-21)**: https://blog.modelcontextprotocol.io/posts/2026-07-28-release-candidate/
- **SEP-2577 (deprecate Roots, Sampling y Logging; ventana ≥12 meses)**: https://modelcontextprotocol.io/seps/2577-deprecate-roots-sampling-and-logging

### Advisories del SDK MCP (verificados 2026-12-01 vía GitHub Advisory API)
- **GHSA-46jr-4wx8-v453** (DoS memoria, sdk 1.3.0–1.31.0 / server 2.0.0–2.2.0; fix: `maxToolInputElements` off by default + `maxRequestBodySize`): https://github.com/advisories/GHSA-46jr-4wx8-v453
- **GHSA-w2fm-25vw-vh7f** (CVE-2026-25536, race condition en reuso de transport stateless vía mcp-handler <1.1.0 / sdk <1.26.0): https://github.com/advisories/GHSA-w2fm-25vw-vh7f
- Intento de verificación 2026-12-01: un advisory citado por la familia de investigación ("OAuth client del SDK permitía al server elegir el authorization server", fix sdk 1.31.0 / client 2.2.0) **no se pudo confirmar en GitHub Advisory API ni por búsqueda de CVE**; omitido hasta localizar su GHSA exacto en github.com/advisories.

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
| Reusar un transport stateless entre sesiones concurrentes | Auth/results leak (GHSA-w2fm-25vw-vh7f) | Construir el transport per-request |
| Actualizar el SDK sin activar `maxToolInputElements`/`maxRequestBodySize` | DoS sin mitigar (fix off by default) | Activar ambos límites tras el upgrade |
