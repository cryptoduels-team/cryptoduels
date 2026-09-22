# Superficie de ataque de extensiones MCP y de AI skills

Extraido de `SKILL.md` (2026-09-22). Los identificadores G40a-c cubren el break de
MCP SEP-2575 (stateless); G41-G46 se corresponden con el checklist verificable de la
skill.


MCP Tasks (ext-tasks) permite operaciones asíncronas con polling. CryptoDuels
expone MCP servers (codegraph, engram) que podrían implementar Tasks.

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


CryptoDuels usa skills dirigidas por IA (`.pi/skills/`). Cada skill contiene
markdown con instrucciones que el LLM interpreta — esto es una superficie de
prompt injection indirecta si las skills son modificadas por un atacante.

**G44: Skills como vector de prompt injection**
- Skills modificadas pueden contener instrucciones maliciosas que el LLM ejecuta
- Mitigar: SHA-256 hash de cada skill en git, verificar integridad antes de carga
- Control: git commit hooks que rechazan cambios no firmados en `.pi/skills/`
- Fuente: [OWASP LLM01:2025 — Prompt Injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)

**G45: Engram memory poisoning**
- mem_save sin validación permite almacenar observaciones maliciosas
- Mitigación en CryptoDuels:
  - G3: Validar fuente de datos antes de ingestar
  - G9: Anti-poisoning: verificar integridad de observaciones
  - G25: Permission-aware: solo requester accede a sus propias memorias
  - Validar topic_key contra allow-list de keys conocidas
- Fuente: [Memory is a Feature. It Is Also an Attack Surface](https://genai.owasp.org/2026/05/13/memory-is-a-feature-it-is-also-an-attack-surface/)

**G46: codegraph como RAG no intencionado**
- Indexación local con búsqueda semántica sobre codebase puede retornar código sensible (keys, internals)
- Mitigar: G25 (permission-aware), G8 (log every query), G30 (no ejecutar código del graph)
- Fuente: [OWASP LLM08:2025 — Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)
