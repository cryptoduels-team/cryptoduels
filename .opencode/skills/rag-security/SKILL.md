---
name: rag-security
description: Security audit and hardening guide for RAG pipelines, vector stores, and MCP-integrated AI tool use in CryptoDuels. Covers OWASP GenAI LLM Top 10:2026, MCP transport security, vector injection, prompt injection, data poisoning, and agent-level defense-in-depth.
trigger: "cuando analices RAG, vector stores, embeddings, semantic search, prompt injection, data poisoning, MCP-RAG, OWASP GenAI, context poisoning, memory poisoning, o AI agent security"
scope: shared
auto_invoke:
  - "auditar seguridad RAG"
  - "evaluar vector store security"
  - "proteger contra prompt injection"
  - "verificar MCP-RAG integration"
  - "OWASP GenAI security"
  - "data poisoning prevention"
  - "context poisoning defense"
---

# RAG Security — Secure Retrieval-Augmented Generation for CryptoDuels

## Trigger
RAG, vector store, embedding, retrieval, semantic search, engram, code-review-graph, MCP, prompt injection, data poisoning, vector injection, LLM security, GenAI, OWASP GenAI, context poisoning, memory poisoning, sandbox, tool-use, tool execution, agent security, agentic AI, MCP-RAG, MCP security, token passthrough, SSRF, state handle, confused deputy, OAuth URL, stdio transport, mix-up attack, localhost redirect, scope minimization, CIMD, authorization URL, XSS, RCE, privilege escalation, proxy scenario

## Description
Security audit and hardening guide for Retrieval-Augmented Generation (RAG) pipelines, vector stores, and MCP-integrated AI tool use in CryptoDuels. Covers OWASP GenAI LLM Top 10:2026, MCP transport security, vector injection, prompt injection, data poisoning, and agent-level defense-in-depth.

## OWASP GenAI LLM Top 10 — RAG Mapeo

> **Edición vigente**: OWASP GenAI LLM Top 10:2026 (publicada 2026-08-03).
> https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/
>
> La tabla siguiente usa identificadores `:2025` porque las URLs individuales de riesgos
> del sitio OWASP siguen la estructura 2025. Los nombres individuales de riesgos 2026
> se verificarán cuando OWASP publique las páginas individuales de la edición 2026.
> Mapeo RAG y severidades son vigentes independientemente del identificador del riesgo.
>
> **Companion**: OWASP Agent Control Standard (ACS), publicado 2026-09-01.
> https://genai.owasp.org/resource/agent-control-standard-acs/
> Aplicable a agentes que ejecutan acciones vía MCP/RAG en CryptoDuels.

| # | Riesgo | Mapeo RAG | Severidad CryptoDuels |
|---|--------|-----------|----------------------|
| 1 | LLM01:2025 Prompt Injection | Indirect injection via poisoned vector chunks | CRITICAL |
| 2 | LLM02:2025 Sensitive Info Disclosure | Embeddings leaking PII/keys on retrieval | CRITICAL |
| 3 | LLM03:2025 Supply Chain | Compromised embedding model or vector DB driver | HIGH |
| 4 | LLM04:2025 Data/Model Poisoning | Poisoned chunks in vector store → context poisoning | CRITICAL |
| 5 | LLM05:2025 Improper Output Handling | LLM output injected into WS/contract calls | HIGH |
| 6 | LLM06:2025 Excessive Agency | Agent executing unauthorized on-chain ops via RAG output | CRITICAL |
| 7 | LLM07:2025 System Prompt Leakage | Prompt leak via vector store query | HIGH |
| 8 | LLM08:2025 Vector/Embedding Weaknesses | Embedding inversion, cross-context leaks, federation conflicts | HIGH |
| 9 | LLM09:2025 Misinformation | Hallucinated contract addresses or game rules from retrieval | HIGH |
| 10 | LLM10:2025 Unbounded Consumption | Token overflow via oversized retrieved context | MEDIUM |

Fuentes:
- https://genai.owasp.org/llm-top-10/ (edición 2025, URLs individuales de riesgos)
- https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/ (edición 2026, PDF/imagen con rankings actualizados)
- https://genai.owasp.org/resource/agent-control-standard-acs/ (ACS companion, Sept 2026)
- https://github.com/genai-security-project

## RAG Pipeline Security

### Document Ingestion

**G1: Sanitizar input antes de embedding**
- Extraer texto crudo ignorando formateo oculto (white-on-white, zero-width chars)
- Validar encoding UTF-8, rechazar binarios disimulados
- Fuente: [OWASP LLM08:2025 — Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

**G2: Clasificar datos por sensibilidad antes de indexar**
- Etiquetar chunks con `dataClass` (public, internal, confidential, restricted)
- Nunca embeddingar: keys, private keys, JWT secrets, SIWE nonces, operator wallet addresses
- Fuente: [OWASP LLM02:2025 — Sensitive Information Disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

**G3: Validar fuente de datos**
- Solo ingestar de repositorios verificados (git SHA, firm signature)
- Rechazar datos de fuentes no verificadas del vector store
- Fuente: [OWASP LLM08:2025 — Data Validation & Source Authentication](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

**G4: Chunking con metadata de acceso**
- Cada chunk debe llevar `allowedRoles` (array de RBAC)
- Filtrado de retrieval por metadata, no post-hoc
- Fuente: [OWASP LLM08:2025 — Permission and Access Control](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

### Embedding Security

**G5: Verificar integridad del modelo de embedding**
- Hash verificado del modelo vs. registry conocido
- No cargar modelos de fuentes no verificadas (supply chain)
- Fuente: [OWASP LLM03:2025 — Supply Chain](https://genai.owasp.org/llmrisk/llm032025-supply-chain/)

**G6: Proteger contra embedding inversion attacks**
- No exponer raw embeddings via API pública
- Limitar acceso a embedding store a servicios internos
- Fuente: [OWASP LLM08:2025 — Embedding Inversion Attacks](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

### Vector Store Protection

**G7: Separación lógica multi-tenant**
- Namespace por proyecto/tenant en vector DB
- Nunca compartir collection entre diferentes dataClass
- Fuente: [OWASP LLM08:2025 — Cross-Context Information Leaks](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

**G8: Monitoreo y logging de retrieval**
- Registrar cada query: query, topK, retrievedChunkIds, timestamp, requester
- Alertar patrones anómalos: query a chunks de otro tenant, volumen excesivo
- Fuente: [OWASP LLM08:2025 — Monitoring and Logging](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

**G9: Anti-poisoning del vector store**
- Validar chunks antes de insertar (checksum, firma)
- Detección de hidden text / zero-width characters en chunks existentes
- Fuente: [OWASP LLM08:2025 — Data Poisoning Attacks](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

### Retrieval Security

**G10: RAG Triad validation**
- Evaluar cada retrieved chunk con: context relevance, groundedness, QA relevance
- Descartar chunks con score bajo en cualquiera de las 3 dimensiones
- Fuente: [OWASP LLM01:2025 — Input and Output Filtering (RAG Triad)](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

**G11: Segregar contenido externo**
- Marcar chunks recuperados como `<<retrieved>>` vs `<<system>>`
- El LLM nunca debe tratar retrieved content como instrucciones del sistema
- Fuente: [OWASP LLM01:2025 — Segregate and Identify External Content](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

**G12: Rate limiting de queries vectoriales**
- Límite de queries/segundo por tenant
- Detección de scraping: queries consecutivas con alta similitud
- Fuente: [OWASP LLM10:2025 — Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)

## Prompt Injection Defense

### System Prompt Protection

**G13: Nunca incluir secrets en system prompt**
- API keys, private keys, connection strings deben externalizarse
- El system prompt NO es un control de seguridad
- Fuente: [OWASP LLM07:2025 — Separate Sensitive Data from System Prompts](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)

**G14: Guardrails externos al LLM**
- Validar output del LLM con código determinista, no confiar en el modelo
- Implementar un layer de post-processing que verifique compliance
- Fuente: [OWASP LLM07:2025 — Implement Guardrails](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)

**G15: No delegar security controls al LLM**
- Autorización, RBAC, privilege bounds checks deben ser deterministas
- El LLM no es un motor de decisión de seguridad
- Fuente: [OWASP LLM07:2025 — Security Controls Independently](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)

### Input Sanitization

**G16: Constrain model behavior**
- System prompt con role, capabilities, limitations explícitos
- Instrucciones de ignorar intentos de modificar core instructions
- Fuente: [OWASP LLM01:2025 — Constrain Model Behavior](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

**G17: Validar output format**
- Especificar formato de salida (JSON schema, Zod)
- Validar con código determinista antes de usar el output
- Fuente: [OWASP LLM01:2025 — Define and Validate Expected Output Formats](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

### Output Validation

**G18: Zero-trust en LLM output**
- Tratar output del LLM como input de usuario no confiable
- Sanitizar antes de pasar a funciones backend (shell, DB, HTTP)
- Fuente: [OWASP LLM05:2025 — Improper Output Handling](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

**G19: Context-aware output encoding**
- HTML encoding para web content
- SQL parameterized queries para DB operations
- CSP headers para mitigar XSS de LLM output
- Fuente: [OWASP LLM05:2025 — Prevention and Mitigation Strategies](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

**G20: CSP nonce-based para contenido generado por LLM**
- CryptoDuels ya usa nonce-based CSP en proxy.ts — extender a contenido LLM-generated
- Nunca usar `unsafe-inline` para contenido LLM
- Fuente: [OWASP LLM05:2025 — Content Security Policies](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

## Data Leakage Prevention

### PII Handling

**G21: Detectar y redactar PII antes de embedding**
- Regex + NLP para identificar: names, emails, phone numbers, addresses
- Redactar PII con tokenization antes de ingestar al vector store
- Fuente: [OWASP LLM02:2025 — Sensitive Information Disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

**G22: No embeddingar datos on-chain sensibles**
- Private keys, seed phrases, SIWE message raw nunca en embeddings
- On-chain addresses son public — OK para embedding, pero no para PII linked
- Fuente: [OWASP LLM02:2025 — PII in LLM context](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

### Sensitive Data Classification

**G23: Classificar datos del codebase**
- `.env`, private keys, operator wallet configs → restricted
- Contract ABI, game rules → public/internal
- Vector store queries deben filtrar por class
- Fuente: [OWASP LLM02:2025 — Classification](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

**G24: No exponer system prompt ni reglas internas**
- El system prompt puede revelar: DB type, rate limits, role structures
- Revelar guardrails permite attacker adaptar sus ataques
- Fuente: [OWASP LLM07:2025 — Exposure of Internal Rules](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)

### Access Control

**G25: Permission-aware retrieval**
- Cada query vectorial debe incluir `userRoles` del requester
- El vector store filtra chunks donde `allowedRoles` no incluye `userRoles`
- Implementar al nivel del vector DB, no post-retrieval
- Fuente: [OWASP LLM08:2025 — Permission and Access Control](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

**G26: Least privilege para MCP tools**
- Cada MCP server tool debe tener scope mínimo
- Incremental scope elevation (scope minimization)
- Fuente: [MCP Security Best Practices — Scope Minimization](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

## Model Security

### DoS Prevention

**G27: Rate limiting de LLM calls**
- Límite de tokens generados por segundo por tenant
- Detección de prompt stuffing: queries con >maxTokens de input
- Fuente: [OWASP LLM10:2025 — Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)

**G28: Token budget por query**
- Limitar maxTokens de output por llamada al LLM
- Truncar context retrieval si excede maxContextTokens
- Fuente: [OWASP LLM10:2025 — Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)

### Output Validation

**G29: Verificar output del LLM antes de execution**
- Validar que outputs que afectan on-chain ops sean verificados
- Nunca ejecutar LLM output directamente como código o transacción
- Fuente: [OWASP LLM05:2025 — Improper Output Handling](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

**G30: Human-in-the-loop para acciones de alto riesgo**
- Requirir aprobación humana para: contract upgrades, fund transfers, ownership changes
- Fuente: [OWASP LLM01:2025 — Require Human Approval](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

### Supply Chain

**G31: Verificar supply chain de modelos y dependencias**
- Hash verificado de modelos de embedding vs. known good
- Dependencias de vector DB verificadas (SBOM)
- Fuente: [OWASP LLM03:2025 — Supply Chain](https://genai.owasp.org/llmrisk/llm032025-supply-chain/)

## MCP-RAG Integration Security

CryptoDuels usa 2 MCP servers que integran RAG/contexto:

### code-review-graph
- **Función**: Code knowledge graph con semantic search sobre codebase
- **Riesgo**: Semantic search puede retornar código sensible (keys, internals)
- **Mitigación**:
  - G25: Filtrar por permission-aware (solo chunks del repo del requester)
  - G8: Log every graph query con requester identity
  - G30: Nunca ejecutar código del graph directamente

### engram
- **Función**: Persistent memory con FTS5 + semantic search
- **Riesgo**: Memory poisoning — attacker puede guardar observaciones maliciosas
- **Mitigación**:
  - G3: Validar fuente de datos antes de ingestar
  - G9: Anti-poisoning: verificar integridad de observaciones
  - G25: Permission-aware: solo requester accede a sus propias memorias
  - G26: Least privilege: scope de queries limitado a proyecto del requester

### Security Best Practices MCP (aplicable a todos los servers)

**G32: State Handle Hijacking**
- Nunca tratar poseción de state handle como autenticación
- Generar handles no-determinísticos con secure RNG
- Bind handles server-side: `<user_id>:<handle>`
- Fuente: [MCP Security — State Handle Hijacking](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G33: Token Passthrough**
- Nunca aceptar tokens no emitidos para el MCP server
- Validar audience claim según RFC9068
- Fuente: [MCP Security — Token Passthrough](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G34: SSRF Prevention**
- Bloquear private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16)
- Requerir HTTPS para OAuth URLs en producción
- Validar redirect targets
- Fuente: [MCP Security — SSRF](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G35: OAuth URL Validation**
- Solo permitir `http://` y `https://` (http solo para loopback dev)
- Rechazar `javascript:`, `data:`, `file:`, `vbscript:`
- No usar shell execution para abrir URLs
- Fuente: [MCP Security — OAuth URL Validation](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G36: stdio Transport Security**
- Sandboxing/containerización para procesos spawned
- Restringir filesystem access para MCP servers spawned
- Log every stdio transport usage
- Fuente: [MCP Security — stdio Transport Security](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G37: Confused Deputy Problem**
- Per-client consent storage antes de cada third-party auth flow
- Consent UI con CSRF protection y frame-ancestors CSP
- Redirect URI exact string matching
- OAuth state parameter: single-use, short expiry, server-side storage
- Fuente: [MCP Security — Confused Deputy](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G38: Mix-Up Attacks**
- Bind authorization response al authorization server original
- Validar `iss` claim en authorization response
- Fuente: [MCP Security — Mix-Up Attacks](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G39: Scope Minimization**
- Minimal initial scope set (solo low-risk discovery/read)
- Incremental scope elevation via WWW-Authenticate challenges
- No wildcard scopes (`*`, `all`, `full-access`)
- Fuente: [MCP Security — Scope Minimization](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G40: Local MCP Server Compromise**
- Pre-configuration consent: mostrar comando exacto sin truncar
- Sandbox MCP servers con filesystem/network restrictions
- No ejecutar MCP servers de fuentes no verificadas
- Fuente: [MCP Security — Local MCP Server Compromise](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

## MCP Tasks Extension — Attack Surface

MCP Tasks (ext-tasks) permite operaciones asíncronas con polling. CryptoDuels
expone MCP servers (code-review-graph, engram) que podrían implementar Tasks.

**G41: Polling sin autenticación es attack surface**
- Tasks/get sin auth permite enumeración de task IDs y states
- Mitigar: requiere SIWE session token para toda operación MCP
- Fuente: [MCP Tasks Extension](https://modelcontextprotocol.io/extensions/tasks/overview)

**G42: Cooperative cancellation = ataque de negación**
- tasks/cancel es best-effort — un atacante puede enviar cancel masivo
- Mitigar: rate limiting por sesión, cancel solo por task owner
- Fuente: [MCP Tasks Extension — Cancellation](https://modelcontextprotocol.io/extensions/tasks/overview)

**G43: Mid-flight input = confused deputy**
- tasks/input_required expone elicitation que un atacante puede manipular
- Mitigar: validar inputResponses con Zod schema, no confiar en client input
- Fuente: [MCP Tasks Extension — Mid-flight input](https://modelcontextprotocol.io/extensions/tasks/overview)

## AI Skills como Superficie de Ataque

CryptoDuels usa skills dirigidas por IA (`.opencode/skills/`). Cada skill contiene
markdown con instrucciones que el LLM interpreta — esto es una superficie de
prompt injection indirecta si las skills son modificadas por un atacante.

**G44: Skills como vector de prompt injection**
- Skills modificadas pueden contener instrucciones maliciosas que el LLM ejecuta
- Mitigar: SHA-256 hash de cada skill en git, verificar integridad antes de carga
- Control: git commit hooks que rechazan cambios no firmados en `.opencode/skills/`
- Fuente: [OWASP LLM01:2025 — Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

**G45: Engram memory poisoning**
- mem_save sin validación permite almacenar observaciones maliciosas
- Mitigación en CryptoDuels:
  - G3: Validar fuente de datos antes de ingestar
  - G9: Anti-poisoning: verificar integridad de observaciones
  - G25: Permission-aware: solo requester accede a sus propias memorias
  - Validar topic_key contra allow-list de keys conocidas
- Fuente: [Memory is a Feature. It Is Also an Attack Surface](https://genai.owasp.org/2026/05/13/memory-is-a-feature-it-is-also-an-attack-surface/)

**G46: Code-review-graph como RAG no intencionado**
- Semantic search sobre codebase puede retornar código sensible (keys, internals)
- Mitigar: G25 (permission-aware), G8 (log every query), G30 (no ejecutar código del graph)
- Fuente: [OWASP LLM08:2025 — Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

## Checklist de Seguridad RAG

| # | Regla | Verificable | Auto | Manual |
|---|-------|-------------|------|--------|
| G1 | Sanitizar input antes de embedding | ✅ | | |
| G2 | Clasificar datos por sensibilidad | ✅ | | |
| G3 | Validar fuente de datos | ✅ | | |
| G4 | Chunking con metadata de acceso | ✅ | | |
| G5 | Verificar integridad del modelo | ✅ | | |
| G6 | Proteger contra embedding inversion | ✅ | | |
| G7 | Separación lógica multi-tenant | ✅ | | |
| G8 | Logging de retrieval | ✅ | | |
| G9 | Anti-poisoning vector store | ✅ | | |
| G10 | RAG Triad validation | ✅ | | |
| G11 | Segregar contenido externo | ✅ | | |
| G12 | Rate limiting queries vectoriales | ✅ | | |
| G13 | No incluir secrets en system prompt | ✅ | | |
| G14 | Guardrails externos al LLM | ✅ | | |
| G15 | No delegar security controls al LLM | ✅ | | |
| G16 | Constrain model behavior | ✅ | | |
| G17 | Validar output format | ✅ | | |
| G18 | Zero-trust en LLM output | ✅ | | |
| G19 | Context-aware output encoding | ✅ | | |
| G20 | CSP nonce-based para LLM content | ✅ | | |
| G21 | Detectar y redactar PII | ✅ | | |
| G22 | No embeddingar datos on-chain sensibles | ✅ | | |
| G23 | Classificar datos del codebase | ✅ | | |
| G24 | No exponer system prompt | ✅ | | |
| G25 | Permission-aware retrieval | ✅ | | |
| G26 | Least privilege MCP tools | ✅ | | |
| G27 | Rate limiting LLM calls | ✅ | | |
| G28 | Token budget por query | ✅ | | |
| G29 | Verificar output antes de execution | ✅ | | |
| G30 | Human-in-the-loop high-risk | ✅ | | |
| G31 | Verificar supply chain modelos | ✅ | | |
| G32 | State Handle security | ✅ | | |
| G33 | Token Passthrough prevention | ✅ | | |
| G34 | SSRF Prevention | ✅ | | |
| G35 | OAuth URL Validation | ✅ | | |
| G36 | stdio Transport Security | ✅ | | |
| G37 | Confused Deputy prevention | ✅ | | |
| G38 | Mix-Up Attack prevention | ✅ | | |
| G39 | Scope Minimization | ✅ | | |
| G40 | Local MCP Server Compromise | ✅ | | |
| G41 | MCP Tasks polling auth | ✅ | | |
| G42 | MCP Tasks cancel rate limit | ✅ | | |
| G43 | MCP Tasks input validation | ✅ | | |
| G44 | AI Skills integrity verification | ✅ | | |
| G45 | Engram memory poisoning defense | ✅ | | |
| G46 | Code-review-graph RAG controls | ✅ | | |

## References

### OWASP GenAI LLM Top 10
- [OWASP GenAI Security Project](https://genai.owasp.org/)
- [LLM Top 10 for 2025](https://genai.owasp.org/llm-top-10/) (URLs individuales de riesgos)
- [LLM Top 10 for 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/) (edición vigente, PDF)
- [Agent Control Standard (ACS)](https://genai.owasp.org/resource/agent-control-standard-acs/) (companion, Sept 2026)
- [GenAI Security Industry Framework Crosswalk](https://genai.owasp.org/resource/genai-security-industry-framework-crosswalk/) (Sept 2026)
- [LLM01:2025 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- [LLM02:2025 Sensitive Information Disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)
- [LLM03:2025 Supply Chain](https://genai.owasp.org/llmrisk/llm032025-supply-chain/)
- [LLM04:2025 Data and Model Poisoning](https://genai.owasp.org/llmrisk/llm042025-data-and-model-poisoning/)
- [LLM05:2025 Improper Output Handling](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)
- [LLM06:2025 Excessive Agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)
- [LLM07:2025 System Prompt Leakage](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)
- [LLM08:2025 Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)
- [LLM09:2025 Misinformation](https://genai.owasp.org/llmrisk/llm092025-misinformation/)
- [LLM10:2025 Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)
- [OWASP Top 10 for LLMs 2025 (Spanish)](https://genai.owasp.org/resource/top-10-2025-de-riesgos-y-mitigaciones-para-llms-y-aplicaciones-de-ia-generativa/)
- [GenAI Exploit Round-up Q1 2026](https://genai.owasp.org/2026/04/14/owasp-genai-exploit-round-up-report-q1-2026/)
- [Memory is a Feature. It Is Also an Attack Surface](https://genai.owasp.org/2026/05/13/memory-is-a-feature-it-is-also-an-attack-surface/)

### MCP Security
- [MCP Security Best Practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)
- [MCP Tasks Extension](https://modelcontextprotocol.io/extensions/tasks/overview) (async tasks, polling, cancellation)
- [MCP Tasks Specification](https://github.com/modelcontextprotocol/ext-tasks) (ext-tasks repo)
- [MCP Authorization Specification](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/index)
- [MCP Authorization Security Considerations](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations.md)
- [RFC 9068: OAuth 2.0 Security Best Current Practice](https://www.rfc-editor.org/rfc/rfc9068.html)
- [RFC 9728: OAuth 2.0 Protected Resource Metadata](https://datatracker.ietf.org/doc/html/rfc9728)
- [RFC 9207: OAuth 2.0 Mix-Up Attacks](https://datatracker.ietf.org/doc/html/rfc9207)
- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [MCP SEP-1024: Client Security Requirements for Local Server Installation](https://modelcontextprotocol.io/seps/1024-mcp-client-security-requirements-for-local-server-.md)

### CryptoDuels Specific
- [blockchain-game-security skill](.opencode/skills/blockchain-game-security/SKILL.md)
- [security-hardening-app skill](.opencode/skills/security-hardening-app/SKILL.md)
- [ws-protocol skill](.opencode/skills/ws-protocol/SKILL.md)
- [siwe-authentication skill](.opencode/skills/siwe-authentication/SKILL.md)

---

Last updated: 2026-09-08