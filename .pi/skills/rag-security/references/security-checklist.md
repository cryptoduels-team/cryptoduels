# RAG Security — Checklist verificable (G1-G46)

Extraido de `SKILL.md` (2026-09-22). La columna `Auto` marca las reglas que un script puede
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
| G40a | initialize eliminado (stateless) | ✅ | | |
| G40b | _meta obligatorio per-request | ✅ | | |
| G40c | server/discover obligatorio | ✅ | | |
| G41 | MCP Tasks polling auth | ✅ | | |
| G42 | MCP Tasks cancel rate limit | ✅ | | |
| G43 | MCP Tasks input validation | ✅ | | |
| G44 | AI Skills integrity verification | ✅ | | |
| G45 | Engram memory poisoning defense | ✅ | | |
| G46 | Code-review-graph RAG controls | ✅ | | |
