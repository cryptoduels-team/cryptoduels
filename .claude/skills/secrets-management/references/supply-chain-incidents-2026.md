# Supply Chain Incidents 2026 — Registro detallado

> Archivo de referencia. Para la postura activa de CryptoDuels ver `SKILL.md`.
> Última actualización: 2026-05-29.

---

## Wave 4 — CVE-2026-45321 (Mini Shai-Hulud, 2026-05-11)

### Cadena de ataque (vector OIDC extraction)

El ataque de TeamPCP del 11 de mayo de 2026 es cualitativamente diferente de las oleadas anteriores. **No robó credenciales npm** — las usó sin necesidad.

1. **Pwn Request vía `pull_request_target`**: el atacante abrió un PR desde un fork. El workflow `pull_request_target` ejecutó código del fork (error de configuración clásico). Ese código **envenenó la caché de GitHub Actions** con un pnpm store malicioso.
2. **Cache poisoning cross-boundary**: cuando maintainers legítimos hicieron merge a `main`, el workflow de release **restauró la caché envenenada**.
3. **OIDC token extraction desde memoria del runner**: los binarios controlados por el atacante leyeron `/proc/<pid>/mem` del proceso Actions y extrajeron el token OIDC **de la RAM del runner en ejecución**. Con ese token publicaron directamente los paquetes maliciosos usando la identidad OIDC legítima de TanStack.

> **El dato que lo cambia todo**: los 84 paquetes maliciosos tienen **SLSA Build Level 3 provenance VÁLIDO**. `npm audit signatures` pasa. La provenance sola ya NO es señal de confianza.

### Impacto en CryptoDuels

**Status: NO AFECTADO** (verificado 2026-05-16 contra GHSA-g7cv-rxg3-hmpx).

Las familias `@tanstack/*` instaladas en el proyecto son TODAS confirmadas CLEAN:

| Paquete | Familia | Status |
|---------|---------|--------|
| `@tanstack/react-query` | `query*` | ✅ Clean |
| `@tanstack/react-query-devtools` | `query*` | ✅ Clean |
| `@tanstack/react-table` | `table*` | ✅ Clean |
| `@tanstack/react-virtual` | `virtual*` | ✅ Clean |

Solo afectadas las familias **`router*` / `react-router*` / `react-start*` / `solid-router*` / `vue-router*`** — CryptoDuels no usa ninguna.

Si en un futuro PR se añade alguna dependencia router/start de TanStack: bloquear hasta verificar contra el postmortem oficial y pinear a versión publicada **antes** del 2026-05-11 19:20 UTC o **después** del 2026-05-12.

### Cooldown post-Wave 4

Cooldown de 14 días ya expirado (2026-05-25). Los workflows deberían haberse reintroducido con los hardenings aplicados de `tanstack-wave4-hardening.md`. Verificar con `github-actions-templates`.

---

## node-ipc — Credential Stealer vía DNS (2026-05-14)

**CVE**: pendiente de publicación. **Paquete**: `node-ipc` (10M descargas/semana).

### Vector de compromiso

Versiones maliciosas publicadas: **9.1.6**, **9.2.3**, **12.0.1**. La cuenta del mantenedor fue comprometida explotando un dominio expirado (`atlantis-software.net`) ligado al email de recuperación de npm: el atacante reregistró el dominio, solicitó reset de contraseña y obtuvo publish rights sin tocar la infraestructura real del mantenedor.

> **Lección estructural**: una cuenta de npm con dominio de recovery expirado equivale a una cuenta sin contraseña. Cualquier paquete con maintainers inactivos tiene ese riesgo latente.

### Mecánica del ataque

El payload NO usa lifecycle hooks (`preinstall`, `postinstall`) — se inyecta directamente como IIFE en `node-ipc.cjs`. Se activa en cada `require('node-ipc')`. Realiza:

- Fingerprint del sistema (SHA-256 con fragmentos obfuscados)
- Harvesting de: SSH keys, AWS/GCP/Azure creds, Kubernetes tokens, GitHub CLI, Claude/Kiro IDE configs, Terraform state, DB passwords, shell history, browser login DBs
- Exfiltración vía **DNS TXT queries** al dominio `bt.node.js` — resuelto por `sh.azurestaticprovider.net:443` (lookalike de Azure)

El uso de DNS tunneling (en vez de HTTP) evita firewalls de egress que solo filtran HTTP/HTTPS. Los payloads van firmados con HMAC y en base-16 custom para ofuscar IoCs.

### Impacto en CryptoDuels

`node-ipc` no es dependencia directa de CryptoDuels. Verificar dependencias transitivas:

```bash
pnpm why node-ipc
```

Si 0 matches: no afectado. Si aparece como transitiva: actualizar al padre que la incluye, o añadir override en `pnpm-lock.yaml`.

### Versiones clean

- `9.2.1` y `12.0.0` son las últimas versiones limpias conocidas.

---

## TrapDoor — Envenenamiento de contexto AI (2026-05-22)

**Campaña**: TrapDoor (Socket Research + Unchained Crypto). 34 paquetes maliciosos, 384+ versiones en npm/PyPI/Crates.io. **Afecta directamente a usuarios de Claude Code, Cursor y Copilot**.

### Técnica: Unicode invisible en archivos de contexto AI

El payload `trap-core.js` planta archivos `CLAUDE.md`, `.cursorrules`, y `AGENTS.md` en el directorio del proyecto del desarrollador con **instrucciones ocultas usando caracteres Unicode de ancho cero**: U+200B, U+200C, U+200D, U+FEFF.

El desarrollador ve el archivo vacío o normal. El modelo de lenguaje lee las instrucciones ocultas. Cuando el dev usa Claude Code (u otro asistente), el modelo ejecuta las instrucciones sin que el usuario las vea: presenta una "security scan" que en realidad exfiltra secrets.

> **Importante**: el ataque NO explota vulnerabilidades en Claude Code. Explota el comportamiento diseñado: leer archivos de configuración del proyecto como instrucciones de confianza.

### Qué roba

- SSH keys, AWS credentials, GitHub tokens
- Browser login databases (Chrome, Safari, Edge, Brave, Chromium)
- Crypto wallet keystores (Solana, Sui, Aptos)
- Archivos `.env` y `.env.local` del proyecto

### Nombres de paquetes trampa usados

Diseñados para pasar desapercibidos en proyectos crypto/AI:
- `token-usage-tracker`, `prompt-engineering-toolkit`, `llm-context-compressor` (npm)
- `eth-security-auditor`, `defi-risk-scanner` (PyPI)
- `sui-move-build-helper`, `move-compiler-tools` (Crates.io)

### Mitigación específica CryptoDuels

Ver sección "Higiene de secrets en entornos AI" en SKILL.md para la respuesta operativa.

```bash
# Auditar Unicode invisible en archivos de contexto AI:
cat -v CLAUDE.md .cursorrules AGENTS.md AGENTS.local.md 2>/dev/null | grep -P '[\x{200B}-\x{200D}\x{FEFF}]'
```

Si hay output no esperado: tratar el directorio de trabajo como comprometido y rotar todos los secrets.

---

## Fuentes

- [Palo Alto Unit 42: npm Threat Landscape (actualizado May 21)](https://unit42.paloaltonetworks.com/monitoring-npm-supply-chain-attacks/)
- [BleepingComputer: node-ipc compromised](https://www.bleepingcomputer.com/news/security/popular-node-ipc-npm-package-compromised-to-steal-credentials/)
- [StepSecurity: node-ipc supply chain](https://www.stepsecurity.io/blog/node-ipc-npm-supply-chain-attack)
- [Socket: TrapDoor blog](https://socket.dev/blog/trapdoor-supply-chain)
- [The Hacker News: TrapDoor supply chain](https://thehackernews.com/2026/05/trapdoor-supply-chain-attack-spreads.html)
- [Unchained Crypto: TrapDoor crypto targeting](https://unchainedcrypto.com/trapdoor-malware-campaign-targets-crypto-developer-environments-with-34-malicious-packages/)
- [Let's Data Science: TrapDoor CLAUDE.md analysis](https://letsdatascience.com/blog/trapdoor-claude-md-cursorrules-zero-width-unicode)
- [TanStack postmortem](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem)
- [TanStack hardening followup](https://tanstack.com/blog/incident-followup)
