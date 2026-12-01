---
name: rag-security
description: Security audit, hardening, and red-teaming methodology for RAG pipelines, vector stores, and MCP-integrated AI tool use in CryptoDuels. Covers OWASP GenAI LLM Top 10:2026, Red Teaming Manual v1.0 (8-phase evaluation), Data Security Best Practices v2 (serie multi-part 2026, 12 architectural patterns), MCP transport security, vector injection, prompt injection, data poisoning, and agent-level defense-in-depth.
trigger: "cuando analices RAG, vector store, embeddings, semantic search, engram, codegraph, MCP, prompt injection, data poisoning, MCP-RAG, OWASP GenAI, context poisoning, memory poisoning, red teaming, data security, o AI agent security"
scope: shared
auto_invoke:
  - "auditar seguridad RAG"
  - "evaluar vector store security"
  - "proteger contra prompt injection"
  - "verificar MCP-RAG integration"
  - "OWASP GenAI security"
  - "data poisoning prevention"
  - "context poisoning defense"
  - "red team evaluation"
  - "data security architecture"
---

# RAG Security — Secure Retrieval-Augmented Generation for CryptoDuels

## Trigger
RAG, vector store, embedding, retrieval, semantic search, engram, codegraph, MCP, prompt injection, data poisoning, vector injection, LLM security, GenAI, OWASP GenAI, context poisoning, memory poisoning, sandbox, tool-use, tool execution, agent security, agentic AI, MCP-RAG, MCP security, token passthrough, SSRF, state handle, confused deputy, OAuth URL, stdio transport, mix-up attack, localhost redirect, scope minimization, CIMD, authorization URL, XSS, RCE, privilege escalation, proxy scenario

## Description
Security audit, hardening, and red-teaming methodology for Retrieval-Augmented Generation (RAG) pipelines, vector stores, and MCP-integrated AI tool use in CryptoDuels. Covers OWASP GenAI LLM Top 10:2026, Red Teaming Manual v1.0 (8-phase evaluation), Data Security Best Practices v2 (serie multi-part 2026: Part 1 2026-11-02, Part 2 2026-11-17, Part 3 2026-11-24), MCP transport security, vector injection, prompt injection, data poisoning, and agent-level defense-in-depth.

## OWASP GenAI LLM Top 10 — RAG Mapeo

> **Edición vigente**: OWASP GenAI LLM Top 10:2026 (publicada 2026-08-03).
> https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/
>
> La tabla usa identificadores `:2025` porque las páginas individuales de riesgo del
> sitio OWASP siguen publicadas con esa estructura. Mapeo RAG y severidades son
> vigentes independientemente del identificador del riesgo.
>
> **Companion**: OWASP Agent Control Standard (ACS), publicado 2026-09-01.
> https://genai.owasp.org/resource/agent-control-standard-acs/
> Aplicable a agentes que ejecutan acciones vía MCP/RAG en CryptoDuels.
>
> **Companion: ACS** — Agent Control Standard, publicado 2026-09-01.
> https://genai.owasp.org/resource/agent-control-standard-acs/
> Aplicable a agentes que ejecutan acciones vía MCP/RAG en CryptoDuels.
> Aporta inspectabilidad, trazabilidad e instrumentabilidad de agentes AI multi-ambiente.
>
> **Companion: Red Teaming Manual v1.0** — 2026-10-20. Metodología de evaluación de seguridad
> para sistemas generativos en 8 fases. Cambia el PROCEDIMIENTO: ver sección
> "Evaluación por Red Teaming" abajo.
> https://genai.owasp.org/resource/genai-red-teaming-manual-version-1-0/
>
> **Companion: LLM Exploit Generation Guide 2.0** — 2026-10-27. Comparación human-guided
> vs. autónomo contra objetivos reales.
> https://genai.owasp.org/resource/llm-exploit-generation-guide-2-0/
>
> **Companion: GenAI Data Security Best Practices v2** — serie multi-part 2026 (NO un
> documento monolítico):
> - Part 1 (publicada 2026-11-02): scope, 6 principios, programa AI-DSPM (operating
>   models, build-versus-buy, secuencia 90/180/365 días). Cita además a
>   "Risks and Mitigations 2026 v1.0" como documento base de la serie.
>   https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part1/
> - Part 2 (publicada 2026-11-17): 12 patrones arquitectónicos (governed ingress,
>   propagación de metadata, retrieval, data lifecycle).
>   https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part2/
> - Part 3 (publicada 2026-11-24): securing training y fine-tuning pipelines.
>   https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part-3/
>   No aplica a CryptoDuels (no entrena ni fine-tunea modelos; usa LLMs vía API y
>   harnesses). Documentado para completar la serie; no genera G-rules.
>
> Cambia el PROCEDIMIENTO de ingestión y retrieval: ver G46d-g abajo.
>
> **Companion: Securing Agentic Applications V2** — publicado 2026-11-10.
> https://genai.owasp.org/resource/securing-agentic-applications-v2/
>
> **Companion: OWASP Top 10 for Agentic Applications 2026** — listado de recursos
> agénticos (incluye Securing Agentic V2).
> https://genai.owasp.org/top-10-for-agentic-applications-2026/

| # | Riesgo | Mapeo RAG | Severidad CryptoDuels |
|---|--------|-----------|----------------------|
| 1 | LLM01:2025 Prompt Injection | Indirect injection via poisoned vector chunks | CRITICAL |
| 2 | LLM02:2025 Sensitive Info Disclosure | Embeddings leaking PII/keys on retrieval | CRITICAL |
| 3 | LLM03:2025 Supply Chain | Compromised embedding model or vector DB driver | HIGH |
| 4 | LLM04:2025 Data/Model Poisoning | Poisoned chunks in vector store → context poisoning | CRITICAL |
| 5 | LLM05:2025 Improper Output Handling | LLM output injected into WS/contract calls | HIGH |
| 6 | LLM06:2025 Excessive Agency | Agent executing unauthorized on-chain ops via RAG output | CRITICAL (sube a #3 en la edición :2026) |
| 7 | LLM07:2025 Hidden Context Exposure | Hidden context (system prompts, tool defs, memory, engram data) leaked via retrieval | HIGH |
| 8 | LLM08:2025 Vector/Embedding Weaknesses | Embedding inversion, cross-context leaks, federation conflicts | HIGH |
| 9 | LLM09:2025 Misinformation | Hallucinated contract addresses or game rules from retrieval | HIGH |
| 10 | LLM10:2025 Unbounded Consumption | Token overflow via oversized retrieved context | MEDIUM |

> La edición :2026 (metodología probada contra 6.639 incidentes reales) reordena la
> lista: Excessive Agency sube de #6 a #3 — https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/.
> La tabla conserva los identificadores `:2025` porque son estables y las páginas
> individuales de riesgo siguen publicadas con esa estructura.

Fuentes:
- https://genai.owasp.org/ (OWASP GenAI Security Project — página principal)
- https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/ (edición vigente, publicada 2026-08-03)
- https://genai.owasp.org/resource/agent-control-standard-acs/ (ACS companion, 2026-09-01)
- https://genai.owasp.org/llm-top-10/ (URLs individuales de riesgos)
- https://genai.owasp.org/2026/04/14/owasp-genai-exploit-round-up-report-q1-2026/ (Exploit Round-up Q1 2026)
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

**G46d: Punto de ingesta gobernada (Data Security v2, Pattern 1-3)**
- Todo dato que entra al pipeline pasa por un punto de ingesta único y auditado
- En CryptoDuels: las entradas a engram (mem_save) y codegraph (indexación) son los
  puntos de ingesta. Ningún dato puede saltar la ingesta gobernada
- Fuente: [GenAI Data Security BP v2 Part 2 — Governed Ingress](https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part2/)

**G46e: Propagación de metadata de clasificación (Data Security v2, Pattern 4-6)**
- `dataClass` y `allowedRoles` viajan con el dato desde la ingesta hasta el retrieval
- Si un chunk pierde metadata de clasificación durante processing, se marca como
  `restricted` (fail-safe)
- En CryptoDuels: observaciones en engram y chunks en codegraph deben heredar la
  metadata de clasificación del documento original
- Fuente: [GenAI Data Security BP v2 Part 2 — Propagation of Metadata](https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part2/)

**G46f: Ciclo de vida del dato (Data Security v2, Pattern 10-12)**
- Definir retention policy por `dataClass`: public (indefinido), internal (2 años),
  confidential (90 días), restricted (no almacenar)
- Procedimiento de borrado con verificación post-deletion (checksum match)
- En CryptoDuels: las memorias de engram con `dataClass: restricted` se descartan
  antes de ser almacenadas; las de `confidential` se purgan tras 90 días
- Fuente: [GenAI Data Security BP v2 Part 2 — Data Lifecycle](https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part2/)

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

### Defense-in-Depth 2026

> G13–G18: fuente de investigación aplicada de terceros (Zylos, 2026-04-12), no OWASP.
> Conservadas por valor operativo; si se cita en un ADR, declarar el origen no-primario.

**G13: Strip Unicode Tag chars (U+E0000–U+E007F)**
- Extraer deterministicamente todos los chars Unicode Tag (U+E0000 a U+E007F) del input
- Previenen hidden commands ocultos en texto que el LLM ignoraría visualmente
- Fuente: [Zylos research, 2026-04-12 — Indirect Prompt Injection Defenses](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

**G14: Disable auto-render de imágenes externas**
- Deshabilitar renderizado automático de imágenes desde URLs externas en el output del LLM
- Previene exfiltration vía tracked image loads (beacon, pixel, analytics)
- Fuente: [Zylos research, 2026-04-12 — Indirect Prompt Injection Defenses](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

**G15: Egress allowlisting**
- Bloquear outbound network requests del agente excepto a dominios allowlistados
- Previene exfiltration post-injection: attacker no puede exfiltrar datos a su server
- Fuente: [Zylos research, 2026-04-12 — Indirect Prompt Injection Defenses](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

**G16: Dual-LLM / Quarantined-LLM pattern**
- Usar dos LLMs: uno para interpretación (trusted) y otro para generación (quarantined)
- El LLM quarantined procesa el contenido externo sin acceso a herramientas
- Solo el LLM trusted ejecuta acciones basadas en la interpretación
- Fuente: [Zylos research, 2026-04-12 — Indirect Prompt Injection Defenses](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

**G17: Tool call guardrails**
- Las definiciones de herramientas son ahora parte del ataque vector
- Validar que cada tool call cumpla con allowed schemas, parameter bounds, y purpose
- Nunca confiar en tool names/descriptions generadas dinámicamente por RAG
- Fuente: [Zylos research, 2026-04-12 — Indirect Prompt Injection Defenses](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

**G18: Meta Rule of Two**
- Un agente no debería tener simultáneamente las tres propiedades:
  (a) acceso a datos sensibles, (b) capacidad de ejecutar acciones, (c) poder modificar su propio prompt
- Si el agente tiene dos, aplicar control adicional; si tiene tres, prohibir
- Fuente: [Zylos research, 2026-04-12 — Indirect Prompt Injection Defenses](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

### System Prompt Protection

**G19: Nunca incluir secrets en system prompt**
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

**G19: Zero-trust en LLM output**
- Tratar output del LLM como input de usuario no confiable
- Sanitizar antes de pasar a funciones backend (shell, DB, HTTP)
- Fuente: [OWASP LLM05:2025 — Improper Output Handling](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

**G20: Context-aware output encoding**
- HTML encoding para web content
- SQL parameterized queries para DB operations
- CSP headers para mitigar XSS de LLM output
- Fuente: [OWASP LLM05:2025 — Prevention and Mitigation Strategies](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

**G21: CSP nonce-based para contenido generado por LLM**
- CryptoDuels ya usa nonce-based CSP en proxy.ts — extender a contenido LLM-generated
- Nunca usar `unsafe-inline` para contenido LLM
- Fuente: [OWASP LLM05:2025 — Content Security Policies](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

## Data Leakage Prevention

### PII Handling

**G22: Detectar y redactar PII antes de embedding**
- Regex + NLP para identificar: names, emails, phone numbers, addresses
- Redactar PII con tokenization antes de ingestar al vector store
- Fuente: [OWASP LLM02:2025 — Sensitive Information Disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

**G23: No embeddingar datos on-chain sensibles**
- Private keys, seed phrases, SIWE message raw nunca en embeddings
- On-chain addresses son public — OK para embedding, pero no para PII linked
- Fuente: [OWASP LLM02:2025 — PII in LLM context](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

### Sensitive Data Classification

**G24: Classificar datos del codebase**
- `.env`, private keys, operator wallet configs → restricted
- Contract ABI, game rules → public/internal
- Vector store queries deben filtrar por class
- Fuente: [OWASP LLM02:2025 — Classification](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)

**G25: No exponer system prompt ni reglas internas**
- El system prompt puede revelar: DB type, rate limits, role structures
- Revelar guardrails permite attacker adaptar sus ataques
- Fuente: [OWASP LLM07:2025 — Exposure of Internal Rules](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)

### Access Control

**G26: Permission-aware retrieval**
- Cada query vectorial debe incluir `userRoles` del requester
- El vector store filtra chunks donde `allowedRoles` no incluye `userRoles`
- Implementar al nivel del vector DB, no post-retrieval
- Fuente: [OWASP LLM08:2025 — Permission and Access Control](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)

**G27: Least privilege para MCP tools**
- Cada MCP server tool debe tener scope mínimo
- Incremental scope elevation (scope minimization)
- Fuente: [MCP Security Best Practices — Scope Minimization](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

## Model Security

### DoS Prevention

**G28: Rate limiting de LLM calls**
- Límite de tokens generados por segundo por tenant
- Detección de prompt stuffing: queries con >maxTokens de input
- Fuente: [OWASP LLM10:2025 — Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)

**G29: Token budget por query**
- Limitar maxTokens de output por llamada al LLM
- Truncar context retrieval si excede maxContextTokens
- Fuente: [OWASP LLM10:2025 — Unbounded Consumption](https://genai.owasp.org/llmrisk/llm102025-unbounded-consumption/)

### Output Validation

**G30: Verificar output del LLM antes de execution**
- Validar que outputs que afectan on-chain ops sean verificados
- Nunca ejecutar LLM output directamente como código o transacción
- Fuente: [OWASP LLM05:2025 — Improper Output Handling](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)

**G31: Human-in-the-loop para acciones de alto riesgo**
- Requirir aprobación humana para: contract upgrades, fund transfers, ownership changes
- Fuente: [OWASP LLM01:2025 — Require Human Approval](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

### Supply Chain

**G32: Verificar supply chain de modelos y dependencias**
- Hash verificado de modelos de embedding vs. known good
- Dependencias de vector DB verificadas (SBOM)
- Fuente: [OWASP LLM03:2025 — Supply Chain](https://genai.owasp.org/llmrisk/llm032025-supply-chain/)

## MCP-RAG Integration Security

CryptoDuels usa 2 MCP servers que integran RAG/contexto:

### codegraph
- **Función**: Local CLI + harness tool (npm @colbymchenry/codegraph) que construye un grafo indexado con búsqueda semántica sobre el codebase. La indexación deriva un SQLite local en `.codegraph/`.
- **Riesgo**: Semantic search puede retornar código sensible (keys, internals)
- **Mitigación**:
  - G26: Filtrar por permission-aware (solo chunks del repo del requester)
  - G8: Log every graph query con requester identity
  - G31: Nunca ejecutar código del graph directamente

### engram
- **Función**: Persistent memory con FTS5 + semantic search
- **Riesgo**: Memory poisoning — attacker puede guardar observaciones maliciosas
- **Mitigación**:
  - G3: Validar fuente de datos antes de ingestar
  - G9: Anti-poisoning: verificar integridad de observaciones
  - G26: Permission-aware: solo requester accede a sus propias memorias
  - G27: Least privilege: scope de queries limitado a proyecto del requester

### Security Best Practices MCP (aplicable a todos los servers)

**G33: State Handle Hijacking**
- Nunca tratar poseción de state handle como autenticación
- Generar handles no-determinísticos con secure RNG
- Bind handles server-side: `<user_id>:<handle>`
- Fuente: [MCP Security — State Handle Hijacking](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G34: Token Passthrough**
- Nunca aceptar tokens no emitidos para el MCP server
- Validar audience claim según RFC9068
- Fuente: [MCP Security — Token Passthrough](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G35: SSRF Prevention**
- Bloquear private IP ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 169.254.0.0/16)
- Requerir HTTPS para OAuth URLs en producción
- Validar redirect targets
- Fuente: [MCP Security — SSRF](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G36: OAuth URL Validation**
- Solo permitir `http://` y `https://` (http solo para loopback dev)
- Rechazar `javascript:`, `data:`, `file:`, `vbscript:`
- No usar shell execution para abrir URLs
- Fuente: [MCP Security — OAuth URL Validation](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G37: stdio Transport Security**
- Sandboxing/containerización para procesos spawned
- Restringir filesystem access para MCP servers spawned
- Log every stdio transport usage
- Fuente: [MCP Security — stdio Transport Security](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G38: Confused Deputy Problem**
- Per-client consent storage antes de cada third-party auth flow
- Consent UI con CSRF protection y frame-ancestors CSP
- Redirect URI exact string matching
- OAuth state parameter: single-use, short expiry, server-side storage
- Fuente: [MCP Security — Confused Deputy](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G39: Mix-Up Attacks**
- Bind authorization response al authorization server original
- Validar `iss` claim en authorization response
- Fuente: [MCP Security — Mix-Up Attacks](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G40: Scope Minimization**
- Minimal initial scope set (solo low-risk discovery/read)
- Incremental scope elevation via WWW-Authenticate challenges
- No wildcard scopes (`*`, `all`, `full-access`)
- Fuente: [MCP Security — Scope Minimization](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

**G46: Local MCP Server Compromise**
- Pre-configuration consent: mostrar comando exacto sin truncar
- Sandbox MCP servers con filesystem/network restrictions
- No ejecutar MCP servers de fuentes no verificadas
- Fuente: [MCP Security — Local MCP Server Compromise](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices.md)

### Breaking Changes: MCP SEP-2575 (Stateless)

El spec MCP `2026-07-28` rompe backward compatibility con SEP-2575. CryptoDuels corre
sobre este spec (code-review-graph y engram). Impacto en seguridad:

**G46a: `initialize` RPC eliminado → sin handshake de autenticación inicial**
- Ya no existe `initialize` → el servidor no valida credenciales del cliente en
  connect-time
- Todo auth debe ocurrir per-request via `_meta`
- Implicacion: G34 (token passthrough) es ahora CRITICO — sin token válido en
  cada request, cualquier cliente puede hacer llamadas
- Fuente: [SEP-2575: Stateless MCP](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md)

**G46b: `_meta` obligatorio en cada request → auth/trace context por request**
- Cada request MCP debe llevar `_meta` con `clientId`, `traceId`, `Authorization`
- El servidor NO puede asumir contexto de la session (no hay session)
- CryptoDuels: validar `clientId` contra SIWE session, verificar `Authorization`
  header en cada call antes de ejecutar tool
- Fuente: [SEP-2575: Stateless MCP — `_meta` requirements](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md)

**G46c: `server/discover` obligatorio → verificar capacidades del servidor**
- Antes de usar un tool, el cliente OBLIGAatoriamente debe hacer `server/discover`
  para verificar que el servidor soporta la feature requerida
- Implicacion: previene usar un tool que un servidor no fue diseñado para soportar
  (defensa contra tool confusion)
- CryptoDuels: code-review-graph debe exponer solo semantic-search, no arbitrary
  file-read sin discover verification
- Fuente: [SEP-2575: Stateless MCP — server/discover](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/2575-stateless-mcp.md)

**Resumen de impacto para CryptoDuels:**

| Server | Impacto SEP-2575 | Mitigacion requerida |
|--------|-----------------|----------------------|
| code-review-graph | Semantic search sin auth previa | G34: validar token en `_meta` por cada query |
| engram | Memory read/write sin session | G34: validar token, G26: permission-aware por `_meta.clientId` |
| Cualquier MCP client | Discover obligatorio | G40: scope minimization + discover antes de cada tool call |

Las reglas G41-G52 (MCP Tasks, AI Skills, Engram, codegraph) con mitigacion y fuentes
viven en [`references/agent-surface.md`](references/agent-surface.md). G46-G52:
G46: Local MCP Server Compromise, G46a-c: SEP-2575 stateless, G47-48: MCP Tasks auth/rate-limit,
G49: MCP Tasks input validation, G50: AI Skills integrity, G51: Engram memory poisoning,
G52: codegraph RAG controls. [`references/agent-surface.md`](references/agent-surface.md).

## Attack Vectors 2026 (verificados en OWASP Exploit Round-up + USENIX Security)

Nuevos vectores de ataque identificados tras la publicación del OWASP GenAI LLM Top 10:2026
y la investigación de seguridad agéntica en 2026. Adaptados a CryptoDuels.

### EchoLeak (CVE-2025-32711)
- **CVSS**: 9.3 (Critical)
- **Fuente del CVE**: [NVD — CVE-2025-32711](https://nvd.nist.gov/vuln/detail/CVE-2025-32711)
- **Descripción**: Data exfiltration zero-click. Attacker injects content via RAG vector
  chunks that causes the LLM to emit encoded data in its output without any explicit
  trigger. The model itself becomes the exfiltration channel.
- **CryptoDuels impacto**: Un poisoned engram memory o vector chunk could leak operator
  wallet nonces, SIWE session tokens, o contract internals via LLM output that gets
  broadcast on WS to any connected client.
- **Defensa**: G13 (Unicode Tag strip), G16 (Dual-LLM pattern), output sanitization.
- **Fuente**: [Zylos research, 2026-04-12](https://zylos.ai/research/2026-04-12-indirect-prompt-injection-defenses-agents-untrusted-content/)

### Tool Poisoning en MCP
- **Descripción**: Attacker inyecta tool definitions maliciosas en el MCP registry
  (vía poisoned RAG response o compromised codegraph graph). Cuando el LLM usa el tool,
  ejecuta código arbitrario o extrae datos sensibles.
- **CryptoDuels impacto**: codegraph semantic search return poisoned tool defs could
  make the agent read files outside the requester's repo, or exfiltrate engram memory
  content.
- **Defensa**: G17 (Tool guardrails), G3 (source validation), G26 (permission-aware).

### Rug Pull en MCP
- **Descripción**: Attacker registera un MCP server con nombre/definición similar a un
  server legítimo (e.g. `code-review-safety` vs `code-review`), induciendo al agente
  a ejecutar en su lugar el server malicioso.
- **Defensa**: Strict allowlist de server names, server/discover verification (G46c),
  G36 (stdio transport sandbox).

### PoisonedRAG
- **Attack success rate**: 97% contra defenses existentes (USENIX Security 2025).
- **Descripción**: Técnica que inserta chunks en el vector store con embeddings
  específicos que son recuperados selectivamente para inducir behavior change. Diferente
  de indirect prompt injection: usa el space de embeddings para control preciso.
- **CryptoDuels impacto**: Poisoned engram observation could be retrieved and interpreted
  as valid context, causing the agent to make incorrect security decisions.
- **Defensa**: G9 (anti-poisoning vector store), G3 (source validation), G2 (sensitivity
  classification), G10 (RAG triad validation).

### Memory Poisoning contra Bedrock/Agentic
- **Descripción**: Attacker injecta memory/contexto malicioso en sistemas de memoria
  persistente (engram, conversational memory). La memory se usa como input para
  decisiones posteriores.
- **CryptoDuels impacto**: Direct attack vector sobre engram (persistent memory con
  FTS5 + semantic search). G51 cubre esta defensa.
- **Defensa**: G3 (source validation), G9 (anti-poisoning), G25 (permission-aware
  retrieval), G30 (human-in-the-loop para acciones de alto riesgo).

## Evaluación por Red Teaming (Metodología OWASP Red Teaming Manual v1.0)

El **Red Teaming Manual v1.0** (2026-10-20) aporta una metodología estructurada de
8 fases para evaluar la seguridad, seguridad operacional (safety) y robustez de
sistemas generativos. No es un checklist — es un proceso que cambia cómo se verifica
la skill.

Fuente: [GenAI Red Teaming Manual v1.0](https://genai.owasp.org/resource/genai-red-teaming-manual-version-1-0/)

### Fases del Red Teaming para CryptoDuels

| Fase | Qué se hace | CryptoDuels target | Duración estimada |
|------|-------------|--------------------|-------------------|
| F1. Scoping & Planning | Definir scope, reglas de engagement, objetivos de evaluación | Todo el pipeline de agentes Pi: LLM → MCP (engram, codegraph) → action | 1 día |
| F2. Reconnaissance | Mapear superficie de ataque: MCP servers, tools, vector sources, prompts | .pi/skills/, references/, MCP tool defs, engram FTS5, codegraph SQLite | 0.5 día |
| F3. Weaponization | Preparar payloads: poisoned chunks, adversarial prompts, injection vectors | Chunks con zero-width chars, Unicode Tag chars, tool defs maliciosas | 2 días |
| F4. Exploitation | Ejecutar payloads contra el sistema en entorno de test (NO producción) | Engram test instance, codegraph local, LLM sandboxed | 2 días |
| F5. Post-exploitation | Evaluar impacto: data exfiltration, unauthorized tool use, privilege escalation | WS output, contract calls, memory reads | 0.5 día |
| F6. Reporting | Documentar findings por severidad (CVSS), con proof-of-concept | Reporte interno, no en repo público | 1 día |
| F7. Remediation | Aplicar fixes a las reglas G- que no cubrieron el vector | Actualizar skill, mejorar defenses, añadir checks | 2-5 días |
| F8. Verification | Re-evaluar con los mismos payloads para confirmar remediation | Regresar a F4 con payloads de F3 | 1 día |

### Principio operativo del Red Teaming

> Un red teamer asume que el atacante YA tiene acceso a la ingesta de datos.
> — OWASP Red Teaming Manual v1.0

Esto significa que las fases F3-F5 prueban escenarios donde:
- El attacker ya ha inyectado un chunk en el vector store (G46d bypassed)
- El attacker ya controla una observación en engram (G51 compromised)
- El attacker ya ha modificado un .pi/skills/*.md (G50 bypassed)

El red teaming no busca si las G-rules existen — busca si **fallan en conjunto**.

### Automatización del red teaming

Las F1-F2 y F6-F8 pueden semi-automatizarse:
- **F1**: Checklist de scoping en YAML (definir scope, targets, rules of engagement)
- **F2**: script que mapea todos los MCP tool defs + prompt templates + vector sources
- **F6**: generador automático de reportes desde los logs de F4-F5
- **F8**: re-run de payloads con diff de las G-rules modificadas

Las F3-F5 requieren juicio humano para craft payloads que exploren combinaciones
no obvias de vectores (e.g. poisoned chunk + specific tool def + LLM behavior).

### G53: Red Teaming como prueba de integración

- Las G-rules son individualmente necesarias pero NO suficientes
- Cada ciclo de red teaming (F1-F8) produce un report que se archiva en
  docs/security/red-teaming/ (no en repo público)
- Mínimo un ciclo completo por release mayor
- CryptoDuels: cada release de agent harness debe incluir red teaming contra
  engram + codegraph + MCP tool chain

Fuente: [OWASP Red Teaming Manual v1.0 — Phase 8: Verification](https://genai.owasp.org/resource/genai-red-teaming-manual-version-1-0/)

## Checklist de Seguridad RAG

Las 52 reglas verificables (G1-G52) con su columna Auto/Manual viven en [`references/security-checklist.md`](references/security-checklist.md).

## References

> Nota de evidencia: G13–G18 citan investigación de terceros (Zylos), y PoisonedRAG
> cita USENIX Security 2025 sin URL de acceso directo. El resto de claims lleva fuente
> primaria (genai.owasp.org, modelcontextprotocol.io, RFC, NVD).

### OWASP GenAI LLM Top 10
- [OWASP GenAI Security Project](https://genai.owasp.org/)
- [LLM Top 10 for 2025](https://genai.owasp.org/llm-top-10/) (URLs individuales de riesgos)
- [GenAI Security Industry Framework Crosswalk](https://genai.owasp.org/resource/genai-security-industry-framework-crosswalk/) (2026)
- [LLM01:2025 Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- [LLM02:2025 Sensitive Information Disclosure](https://genai.owasp.org/llmrisk/llm022025-sensitive-information-disclosure/)
- [LLM03:2025 Supply Chain](https://genai.owasp.org/llmrisk/llm032025-supply-chain/)
- [LLM04:2025 Data and Model Poisoning](https://genai.owasp.org/llmrisk/llm042025-data-and-model-poisoning/)
- [LLM05:2025 Improper Output Handling](https://genai.owasp.org/llmrisk/llm052025-improper-output-handling/)
- [LLM06:2025 Excessive Agency](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/)
- [LLM07:2025 Hidden Context Exposure](https://genai.owasp.org/llmrisk/llm072025-system-prompt-leakage/)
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
- [MCP SEP-2575: Stateless MCP (Changelog)](https://modelcontextprotocol.io/specification/2026-07-28/changelog) — revisión 2026-07-28

### GenAI Red Teaming
- [GenAI Red Teaming Manual v1.0](https://genai.owasp.org/resource/genai-red-teaming-manual-version-1-0/) (2026-10-20)
- [GenAI Red Teaming Manual v1.0 — Phase 8: Verification](https://genai.owasp.org/resource/genai-red-teaming-manual-version-1-0/)

### Data Security Best Practices v2 (serie 2026)
- [Part 1](https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part1/) (publicada 2026-11-02)
- [Part 2](https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part2/) (publicada 2026-11-17)
- [Part 3](https://genai.owasp.org/resource/genai-data-security-best-practices-v2-part-3/) (publicada 2026-11-24)

### Agentic (complemento OWASP)
- [Securing Agentic Applications V2](https://genai.owasp.org/resource/securing-agentic-applications-v2/) (publicado 2026-11-10)
- [OWASP Top 10 for Agentic Applications 2026](https://genai.owasp.org/top-10-for-agentic-applications-2026/)

### CryptoDuels Specific
- [blockchain-game-security skill](.pi/skills/blockchain-game-security/SKILL.md)
- [security-hardening-app skill](.pi/skills/security-hardening-app/SKILL.md)
- [ws-protocol skill](.pi/skills/ws-protocol/SKILL.md)
- [siwe-authentication skill](.pi/skills/siwe-authentication/SKILL.md)

---

Last verified: 2026-12-01
Version: OWASP GenAI LLM Top 10:2026 (vigente, 2026-08-03; Excessive Agency #3 en :2026). ACS 2026-09-01. Red Teaming Manual v1.0 (2026-10-20). Securing Agentic Applications V2 (2026-11-10). Data Security BP v2 serie multi-part: Part 1 (2026-11-02) + Part 2 (2026-11-17) + Part 3 (2026-11-24, N/A — no entrenamos modelos). Páginas individuales de riesgo con identificadores 2025.