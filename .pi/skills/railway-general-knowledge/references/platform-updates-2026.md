# railway-general-knowledge — Platform Updates (sep → nov 2026)

### Postgres en CLI (Sep 4 2026)

- `railway postgres` — gestionar Postgres directamente desde CLI (crear, conectar, backups)
- **One-click Postgres major version upgrades** (Sep 11 2026) — upgrade from dashboard without manual dump/restore or downtime planning. Railway handles the in-place migration.
  - **CryptoDuels impact**: No aplica actualmente (Redis-backed), pero relevante si se agrega Postgres para auditoría de duels, historial on-chain, o logging de analytics.
  - **Reference**: https://railway.com/changelog/2026-09-11-one-click-postgres-major-version-upgrades
- **CryptoDuels impact**: Si el worker migrara de Redis a Postgres para persistencia de estado de duels, esta CLI simplifica la operacion. Actualmente Redis via ioredis es suficiente para session/cache/matchmaking.
- **Reference**: https://railway.com/changelog/2026-09-04-postgres-in-the-railway-cli

### MySQL High Availability (Aug 28 2026)

- MySQL ahora disponible con HA (junto a Redis HA y Postgres HA existentes)
- Failover automatico via MySQL InnoDB Cluster + Router
- **CryptoDuels impact**: Opcion alternativa a Postgres si se necesitara una relational DB en el futuro. Para el worker actual (Redis-backed), no aplica.
- **Reference**: https://railway.com/changelog/2026-08-28-railway-plugin-for-grok-bot

### Feature Flags nativos (Jul 10 2026)

- Feature flags integrados en el dashboard de Railway — activar/desactivar features por environment sin redeploy
- **CryptoDuels impact**: Alternativa a restarts manuales o rollback del worker para habilitar/deshabilitar features de juego. Por ejemplo: deshabilitar un juego nuevo sin redeploy, o habilitar matchmaking en un environment de staging antes de production. Reducir risk de deploy para cambios operacionales.
- **Reference**: https://railway.com/changelog/2026-07-10-feature-flags

### IaC SDK replaces Config as Code (confirmado: Config as Code DEPRECADO)

- **Estado real, no proyección**: `railway.json` / `railway.toml` figuran como **Deprecated**;
  `.railway/railway.ts` es **GA** (Python/Go en beta). Los archivos de Config as Code dejan de
  leerse el **2027-01-01** (hard cutoff oficial; el 2026-12-01 que circuló antes era erróneo) y los servicios nuevos no pueden optar a ese sistema.
  [fuente: https://docs.railway.com/infrastructure-as-code]
- **CryptoDuels ya migró**: `.railway/railway.ts` declara el servicio `worker` como partial y es
  la fuente de verdad de build/start/healthcheck/draining. El gate `scripts/check-railway-iac.mjs`
  corre en CI. Ver [`iac-sdk.md`](iac-sdk.md).
- **Migración guiada (16-oct-2026)**: `railway config migrate` genera el archivo, `--apply` lo
  escribe sin cambiar el sistema de los servicios, `cutover` hace el switch (avisa de redeploys y
  guarda los paths previos), `status` muestra el estado por servicio y `undo` revierte.
  [fuente: https://railway.com/changelog/2026-10-16-activity-feed-filters]

### Incidente de seguridad 21-oct-2026 (REQUIERE ACCIÓN)

- Acceso no autorizado a sistemas internos de Railway (20-oct 13:58 UTC → 22-oct 03:32 UTC).
  Servicios en ejecución **siguieron online**; se pausaron builds/deploys y dashboard/API/CLI
  quedaron intermitentemente fuera de servicio.
- **Impacto**: hasta 1.85% de workspaces (~100k) con variables de entorno expuestas cifradas y un
  subconjunto descifrado usando credenciales de CI comprometidas. El objetivo era robar claves de
  proveedores de IA (distillation). Railway revocó **todos** los access tokens y notificó a los
  vendors para revocar claves.
- **Remediación oficial**: revocar y reaplicar variables sensibles guardadas antes del 21-oct;
  quitar acceso público a bases de datos; revisar audit logs de GitHub y app installations; revisar
  audit logs del container registry.
- **CryptoDuels**: procedimiento paso a paso en `SKILL.md` §7a (secretos a rotar, tokens de CI,
  Redis sin TCP proxy, redeploy manual cuando el valor es literal).
- **Reporte final (10-nov-2026)**: los commits empujados **20-oct 17:03 → 22-oct 22:49 UTC no se
  desplegaron** en la plataforma; quien tenga commits en esa ventana debe re-deployar y recrear
  las credenciales de CLI/CI. [fuente: https://blog.railway.com/p/incident-report-october-security-incident]
  [fuente: https://blog.railway.com/p/security-disclosure-recommendation-recover-failing-deploys]
- **References**: https://blog.railway.com/p/preliminary-report-october-security-incident ·
  https://railway.com/changelog/2026-10-23-october-21-security-incident

### Parches automáticos y rotación que se propaga (30-oct / 5-nov-2026)

- **Automatic security patches**: Railway parchea servicios afectados por CVEs conocidos y los
  redeploya con la imagen actualizada; el admin recibe aviso in-app + email y el cambio aparece en
  el activity feed del proyecto. [fuente: https://railway.com/changelog/2026-10-30-automatic-security-updates]
- **Redeploy tras regenerar credenciales**: al regenerar password/credenciales de un bucket, los
  servicios que referencian esas credenciales **por variable de Railway** se redeployan solos con
  su deployment existente (sin arrastrar commits nuevos). Credenciales escritas a mano = update
  manual. [fuente: https://railway.com/changelog/2026-10-30-automatic-security-updates]
- **Password rotation en HA (5-nov-2026)**: Postgres, MySQL, Redis y MongoDB HA permiten regenerar
  password desde Config → Connection → Regenerate; Railway coordina el cambio, actualiza los
  proxies y redeploya los servicios que la referencian. Si falla antes del commit, restaura la
  password anterior. Las aplicaciones fuera de Railway o credenciales hardcodeadas se actualizan a
  mano. [fuente: https://docs.railway.com/databases/database-view#regenerate-on-a-high-availability-cluster]
- **Workspace token management (5-nov-2026)**: admins revisan y revocan todos los tokens del
  workspace, con autor y fecha; creación/revocación va al audit log.
  [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management]

### Guided migration, cron y trace en CLI (oct–nov 2026)

- `railway cron list` / `railway cron run` sobre las ejecuciones de cron jobs.
  [fuente: https://docs.railway.com/cli/cron]
- `railway trace` — activar tracing e inspeccionar spans de una request desde el terminal.
  [fuente: https://railway.com/changelog/2026-11-06-workspace-token-management]
- `railway upgrade` — actualizar el CLI; varias features de IaC lo requieren.

### Railway Authentication (9-oct-2026)

- Gatea los dominios públicos de deployments nuevos tras un login; pensado para previews de PR.
  Enterprise-only, SAML próximamente. No aplica al worker de CryptoDuels (sin previews Railway) y
  no sustituye la rotación de tokens de CLI/API.
  [fuente: https://railway.com/changelog/railway-ios-auth-openrouter]

### Cloud Agent tasks (13-nov-2026) — no usado en este repo

- `railway ca task run "<prompt>" --repo owner/repo` despacha una tarea a un cloud agent por MCP,
  CLI o API pública; `railway ca task status <id> [--watch]` lee el resultado; `--accept` autoriza
  crear la VM facturable en scripts.
- **CryptoDuels impact**: ninguno. No usamos Cloud Agents; se documenta para no confundirlo con un
  mecanismo de deploy.
  [fuente: https://railway.com/changelog/2026-11-13-cloud-agent-tasks]

### Cloud Agents (`railway ca`)

- `railway ca` — list and manage cloud agent sessions from CLI
- Sessions run on dedicated VMs, accessible from terminal, web, and iOS app
- Each session includes `railway-mcp` for agent-to-deployment workflows
- **Reference**: https://railway.com/changelog/2026-08-20-railway-anon

### Railway Sandboxes (GA — Sep 18 2026)

- Sandboxes now generally available — ephemeral, pre-built dev environments from a branch or commit
- Auto-destroyed after 24h idle or 72h max lifetime (configurable)
- Each sandbox gets its own project, services, Redis, Postgres, domains, and variables
- Perfect for PR-based development: `railway sandbox` spins up a full copy of the prod-like environment
- **CryptoDuels impact**: Podria reemplazar Focused PR Environments para entornos de desarrollo aislados por feature branch. Cada sandbox es un proyecto completo con sus propios services y variables.
- **Reference**: https://railway.com/changelog/2026-09-18-railway-sandboxes

### Railway iOS / Mobile App

- Railway iOS app available — deploy, view logs, manage variables, and trigger deploys from mobile
- Also available for Android via web progressive app
- **Reference**: https://railway.com/changelog/2026-06-19-railway-mobile-app-for-ios

### Railway for iOS (May 15 2026)

- Mobile deployment capability — trigger deploys, check logs, manage services from iOS
- Full OAuth login with `railway login` session sync
- **Reference**: https://railway.com/changelog/2026-05-15-railway-for-ios

### Railway Agent CLI (May 2026)

- `railway setup agent` — auto-installs the `use-railway` skill for Claude Code, Cursor, OpenCode, OpenAI Codex, Factory Droid, and GitHub Copilot, and configures the Railway MCP server
- Idempotent — safe to re-run
- **Reference**: https://docs.railway.com/ai/agent-setup

### Chat Agent Sandbox (May 22 2026)

- Railway Agent runs in an isolated sandbox — no access to your codebase, variables, or production services unless explicitly granted
- Sandboxed agent can still deploy, read logs, and run commands — but cannot access secrets or production resources without approval
- **Reference**: https://railway.com/changelog/2026-05-22-chat-agent-sandbox

### Edge Rules

- Customize Railway's edge behavior before requests reach your service
- Conditions: client IP, CIDR ranges, hostnames, paths, request headers
- Actions: Allow, Block (4xx), Challenge, Redirect (301/302/307/308), Override caching
- **Reference**: https://docs.railway.com/networking/edge-rules

### Redis High Availability

- Convert existing Redis service to cluster with Redis Sentinel + HAProxy
- Automatic failover via Sentinel; HAProxy routes to current primary
- Endpoint variable references auto-updated; hardcoded connection strings need manual update
- **Reference**: https://docs.railway.com/databases/redis-ha

### Access Groups (Enterprise)

- Workspace-level access control: group users, assign roles, attach to projects
- **Reference**: https://docs.railway.com/enterprise/access-groups

### Railway Agent Connectors (beta)

- Connect Notion, Linear, Servicios de error tracking via OAuth, or custom remote MCP server
- **Reference**: https://docs.railway.com/ai/agent-connectors

### Anonymous Deploys (`dev.new`)

- Deploy without an account at `railway.com/new` or `dev.new`
- 60-minute window to build and claim the project
- **Reference**: https://railway.com/changelog/2026-08-20-railway-anon

---

