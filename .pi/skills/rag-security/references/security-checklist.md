# RAG Security — Checklist verificable (G1-G52)

Extraido de `SKILL.md` (2026-10-20). La columna `Auto` marca las reglas que un script puede
verificar; las de `Manual` requieren revision humana.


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
| G13 | Strip Unicode Tag chars | ✅ | | |
| G14 | Disable auto-render imágenes | ✅ | | |
| G15 | Egress allowlisting | ✅ | | |
| G16 | Dual-LLM / Quarantined-LLM | ✅ | | |
| G17 | Tool call guardrails | ✅ | | |
| G18 | Meta Rule of Two | ✅ | | |
| G19 | No incluir secrets en system prompt | ✅ | | |
| G20 | Guardrails externos al LLM | ✅ | | |
| G21 | No delegar security controls al LLM | ✅ | | |
| G22 | Constrain model behavior | ✅ | | |
| G23 | Validar output format | ✅ | | |
| G24 | Zero-trust en LLM output | ✅ | | |
| G25 | Context-aware output encoding | ✅ | | |
| G26 | CSP nonce-based para LLM content | ✅ | | |
| G27 | Detectar y redactar PII | ✅ | | |
| G28 | No embeddingar datos on-chain sensibles | ✅ | | |
| G29 | Classificar datos del codebase | ✅ | | |
| G30 | No exponer system prompt | ✅ | | |
| G31 | Permission-aware retrieval | ✅ | | |
| G32 | Least privilege MCP tools | ✅ | | |
| G33 | Rate limiting LLM calls | ✅ | | |
| G34 | Token budget por query | ✅ | | |
| G35 | Verificar output antes de execution | ✅ | | |
| G36 | Human-in-the-loop high-risk | ✅ | | |
| G37 | Verificar supply chain modelos | ✅ | | |
| G38 | State Handle security | ✅ | | |
| G39 | Token Passthrough prevention | ✅ | | |
| G40 | SSRF Prevention | ✅ | | |
| G41 | OAuth URL Validation | ✅ | | |
| G42 | stdio Transport Security | ✅ | | |
| G43 | Confused Deputy prevention | ✅ | | |
| G44 | Mix-Up Attack prevention | ✅ | | |
| G45 | Scope Minimization | ✅ | | |
| G46 | Local MCP Server Compromise | ✅ | | |
| G46a | initialize eliminado (stateless) | ✅ | | |
| G46b | _meta obligatorio per-request | ✅ | | |
| G46c | server/discover obligatorio | ✅ | | |
| G47 | MCP Tasks polling auth | ✅ | | |
| G48 | MCP Tasks cancel rate limit | ✅ | | |
| G49 | MCP Tasks input validation | ✅ | | |
| G50 | AI Skills integrity verification | ✅ | | |
| G51 | Engram memory poisoning defense | ✅ | | |
| G52 | codegraph RAG controls | ✅ | | |