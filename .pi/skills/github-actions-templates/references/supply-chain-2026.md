# Supply Chain Security 2026 — GitHub Actions Context

> Referencia de eventos críticos de supply chain relevantes para workflows de CryptoDuels.
> Última actualización: 2026-05-15.

## Mini Shai-Hulud Wave 4 (TeamPCP, mayo 2026)

**CVE-2026-45321 | CVSS 9.6 (Critical)**

El 11 de mayo de 2026, TeamPCP lanzó la oleada más grave hasta la fecha: 172 paquetes únicos comprometidos, 403 versiones maliciosas en npm y PyPI en 48 horas.

### Paquetes afectados de relevancia para el ecosistema JS

- `@tanstack/react-router` (12M descargas/semana)
- `@tanstack/query` y derivados
- Paquetes de Mistral AI, Guardrails AI, OpenSearch, UiPath

### La cadena de ataque completa

```
fork malicioso (orphaned commit)
    ↓
pull_request_target + checkout PR head (Pwn Request)
    ↓
cache key predecible → cache poisoning del runner
    ↓
extracción OIDC token de memoria del proceso runner
    ↓
publicación vía Sigstore con SLSA Build Level 3 ✓  ← HISTÓRICO
    ↓
npm lifecycle hooks → robo de credenciales del instalador
    ↓
enumeración de paquetes del maintainer → propagación automática
```

### Por qué `npm audit signatures` no detecta esto

Sigstore certifica QUÉ pipeline produjo el artefacto, no si ese pipeline ejecutó código malicioso. El worm:

1. Robó el OIDC token del runner legítimo de TanStack
2. Ejecutó `npm publish` con ese token desde su propia infraestructura
3. Sigstore emitió un attestation válido (build firmado con credenciales legítimas del proyecto)

**Resultado**: `npm audit signatures` = ✅. Paquete = malicioso.

### Comportamiento del payload

- Se ejecuta en `postinstall` y `prepare` lifecycle hooks
- Roba: GitHub tokens, npm tokens, AWS/GCP/Azure credentials, K8s service account tokens, HashiCorp Vault tokens, todas las env vars
- C2 channel: **Session Protocol** (red de mensajería descentralizada) — 2.3 MB payload embebido
- Autoreplicación: identifica paquetes npm donde la víctima tiene publish access → publica versiones infectadas

### Atribución

TeamPCP (también: DeadCatx3, PCPcat, ShellForce, CipherForce). Historial:
- Mar 2026: Aqua Security Trivy
- Apr 2026: Bitwarden CLI npm
- May 2026: TanStack + 170+ paquetes (Wave 4)

### Víctimas notables

OpenAI confirmó 2 dispositivos comprometidos en su entorno corporativo. Sin acceso a datos de usuarios ni sistemas de producción.

## Impacto en CI/CD de CryptoDuels

CryptoDuels no usa TanStack directamente, pero el patrón del ataque es relevante porque:

1. **`pnpm install` en CI** instala todas las deps del lockfile — un paquete comprometido en el grafo ejecuta su payload en el runner
2. **OIDC tokens en CI** (cuando tengamos CI activo) — si un step malicioso corre en el runner, puede exfiltrar el OIDC token antes de que se revoque
3. **Cooldown de 14 días** en Dependabot para actions mitiga el riesgo (ventana de detección típica < 7 días)

## Defensas operativas (por capa)

| Capa | Control | Eficacia |
|------|---------|---------|
| Instalación | `pnpm install --frozen-lockfile` | Fija versiones exactas del lockfile |
| Lockfile | Revisar diff de `pnpm-lock.yaml` en PRs de Dependabot | Detecta bumps inesperados |
| Audit | `npm audit signatures` | Detecta paquetes SIN provenance — no detecta provenance comprometido |
| Cooldown | 14 días antes de mergear bumps de deps críticas | Captura ventana de detección |
| Behavioral | Herramientas como Socket.dev o Snyk | Detecta lifecycle hooks sospechosos |
| Runner isolation | Cada job en runner fresh (GitHub-hosted) | Limita blast radius por job |
| Egress | Roadmap H2 2026: native egress firewall L7 | Bloquearía el C2 channel de Session Protocol |

## Hoja de ruta de seguridad GitHub Actions 2026

Anunciado el 26 de marzo de 2026, cinco primitivas nuevas:

### 1. Workflow Dependency Locking (preview Q2-Q3 2026)

Sección `dependencies:` en el YAML del workflow que pina TODAS las actions (directas + transitivas) con SHAs. Equivalente a `go.sum` para workflows.

```yaml
# Futuro (no disponible aún):
dependencies:
  - uses: actions/checkout
    sha: 34e114876b0b11c390a56381ad16ebd13914f8d5
  - uses: actions/cache
    sha: <SHA>
```

Hasta que esté disponible: SHA pinning manual + Dependabot.

### 2. Workflow Execution Protections

Rulesets centralizados que controlan quién puede disparar workflows y qué eventos están permitidos. Reemplaza configuración por-workflow por política de organización.

### 3. Native Egress Firewall L7

Firewall de salida nativo a nivel Layer 7 para runners. Habría bloqueado el C2 de Mini Shai-Hulud (Session Protocol en puerto no estándar).

### 4. Scoped Secrets

Secrets limitados a jobs/steps específicos (no solo repos/environments). Reduce blast radius si un step se compromete.

### 5. Actions Data Stream

Telemetría en tiempo real de ejecución a S3 / Azure Event Hub. Fuente inmutable de verdad para auditoría post-incidente.

## Incidentes anteriores relevantes

| Fecha | Incidente | Vector | Lección |
|-------|-----------|--------|---------|
| Mar 2026 | tj-actions/changed-files (23K repos) | Tag mutable | SHA pin obligatorio |
| Mar 2026 | Trivy (Aqua Security) | Compromiso maintainer | Cooldown + verification |
| Apr 2026 | Bitwarden CLI npm | Pipeline hijack | OIDC no es silver bullet |
| May 2026 | Mini Shai-Hulud Wave 4 | Pwn Request + OIDC | `npm audit signatures` insuficiente |

## Referencias

- [GitHub 2026 Security Roadmap](https://github.blog/news-insights/product-news/whats-coming-to-our-github-actions-2026-security-roadmap/)
- [Snyk: TanStack Compromise](https://snyk.io/blog/tanstack-npm-packages-compromised/)
- [StepSecurity: Wave 4 Analysis](https://www.stepsecurity.io/blog/mini-shai-hulud-is-back-a-self-spreading-supply-chain-attack-hits-the-npm-ecosystem)
- [The Hacker News: Wave 4](https://thehackernews.com/2026/05/mini-shai-hulud-worm-compromises.html)
- CVE-2026-45321 / CVSS 9.6
