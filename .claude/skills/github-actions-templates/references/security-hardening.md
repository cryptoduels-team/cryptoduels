# Security Hardening — GitHub Actions

> Referencia detallada de seguridad para workflows de CryptoDuels.
> Cuando reactivemos CI, estos patrones son obligatorios desde el día 1.

## SHA Pinning (obligatorio para third-party actions)

**Por qué**: Tags como `@v6` son MUTABLES. Un atacante que comprometa una action popular puede mover el tag a un commit malicioso. SHA es inmutable — para falsificarlo necesitarías una colisión SHA-1 en un payload Git válido.

**Provenance caveat**: Pinear SHA garantiza inmutabilidad de contenido pero NO de origen. Verifica que el SHA viene del repo oficial (no de un fork) — la plataforma no lo valida automáticamente.

**Formato canónico** (extraído del workflow `.disabled` del proyecto):

```yaml
- uses: actions/checkout@34e114876b0b11c390a56381ad16ebd13914f8d5 # v4.3.1
- uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
- uses: pnpm/action-setup@a15d269cd4658e1107c09f1fabf4cbd7bd1f308a # v4.4.0
```

El comentario trailing preserva legibilidad humana mientras el SHA bloquea el código exacto que auditaste.

**Excepción aceptable**: Actions oficiales de `actions/*` (mantenidas por GitHub) en workflows internos no críticos. Para CryptoDuels (maneja USDC) → SIEMPRE SHA pin todo, incluido `actions/*`.

## Version Cooldown (7-14 días)

Aún con SHA pinning, eres vulnerable a compromisos entre release y tu próximo update. Un delay de 7-14 días captura el 80-90% de ataques de supply chain (la ventana típica de detección es < 1 semana — ver Shai-Hulud worm npm 2025).

**Herramientas**:
- `pinact --min-age 7` — refuerza cooldown automáticamente
- Renovate: `minimumReleaseAge: "7 days"`

## Dependabot para action updates

Configura `.github/dependabot.yml` con `package-ecosystem: github-actions`:

```yaml
- package-ecosystem: "github-actions"
  directory: "/"
  schedule:
    interval: "weekly"
  open-pull-requests-limit: 5
  commit-message:
    prefix: "chore(deps-dev)"
    include: "scope"
```

Dependabot entiende SHA pins (los actualiza con bump de comentario). **Nota**: solo crea Dependabot alerts para actions con semver — actions con SHA pin reciben version updates pero NO security alerts.

## OIDC en lugar de long-lived secrets

GitHub Actions emite tokens OIDC firmados criptográficamente. Cloud providers (Vercel, AWS, GCP, Azure) los validan y dan tokens cortos a cambio. Cero secretos persistentes.

**Permisos obligatorios**:

```yaml
permissions:
  id-token: write   # Para solicitar el JWT OIDC
  contents: read    # Para actions/checkout
```

GitHub Actions desactiva OIDC token minting por defecto — el workflow debe opt-in explícitamente.

### Vercel OIDC Federation

Vercel emite tokens OIDC vía `VERCEL_OIDC_TOKEN` env var. Permite intercambiar por credenciales cortas en AWS/GCP/Azure sin almacenar long-lived secrets.

**Estado deployment Vercel ↔ GitHub Actions** (May 2026):
- Vercel preview/production via GitHub integration → automático, sin OIDC
- Deploy manual desde GH Actions con `npx vercel deploy` → AÚN requiere `VERCEL_TOKEN` long-lived (feature request abierto en Vercel community)
- Próxima evolución: token-less deployments via OIDC (en roadmap, no GA todavía)

Para CryptoDuels: usar **GitHub integration nativa de Vercel** (auto-deploy en push a `main`) → cero tokens en GH Actions. Solo si necesitas deploy custom usar `VERCEL_TOKEN` con permisos mínimos.

### Railway OIDC

Railway no tiene soporte OIDC nativo todavía (May 2026). Para deploy desde CI usar `RAILWAY_TOKEN` short-lived (rotar mensualmente). Alternativa: deploy automático via `railway up` desde branch tracking.

### Lock down `sub` claim

En el cloud provider, restringe el claim `sub` al repo y branch específicos:

```
sub: repo:cryptoduels-team/cryptoduels:ref:refs/heads/main
```

Previene ataques "confused deputy" donde otro repo de la organización intenta secuestrar el rol.

## Least Privilege — `permissions:` por job

Define `permissions:` a nivel de job (no de workflow) para granularidad fina. **Default OBLIGATORIO**: `permissions: contents: read`.

```yaml
jobs:
  type-check:
    permissions:
      contents: read   # solo lectura del repo
    # ...

  deploy:
    permissions:
      contents: read
      id-token: write  # solo este job necesita OIDC
      deployments: write
```

Patrón ya aplicado en el workflow `.disabled` del proyecto.

## `pull_request_target` — peligro extremo

NUNCA uses `pull_request_target` con `ref: ${{ github.event.pull_request.head.sha }}` — checkout de código de fork no confiable corriendo CON SECRETOS = vulnerabilidad crítica.

Si necesitas `pull_request_target`, úsalo solo para labelling/commenting en el código del base branch (NO checkout del PR head).

Para CryptoDuels: como el repo es privado y el equipo es 1-dev + AI, no necesitamos forks externos. NO usar `pull_request_target` nunca.

## Static analysis tooling

| Herramienta | Qué hace | Cuándo usar |
|---|---|---|
| `zizmor` | Static analyzer para workflows YAML, detecta misconfiguraciones comunes | Pre-commit hook + CI cuando reactive |
| `pinact` | Convierte tags a SHA + valida pins | One-time sweep + cada upgrade |
| `gato-x` | Enumeración + attack tool (red team) | Auditoría externa |
| `allstar` (OpenSSF) | GitHub App que enforce políticas org-wide | Cuando crezca el equipo |

Para CryptoDuels solo: `zizmor` + `pinact` cuando reactive CI.

## GitHub Actions 2026 Security Roadmap

Features anunciadas que llegarán en H2 2026:

1. **Workflow lockfile** — sección `dependencies:` en el workflow que pinea TODAS las actions (directas y transitivas) con SHAs. Igual que `go.sum` pero para workflows.
2. **Workflow Execution Protections** — rulesets centralizados controlando quién puede triggerear workflows y qué events están permitidos.
3. **Evaluate Mode** — testear nuevas policies sin enforcement (dry-run de seguridad).
4. **OIDC Custom Properties GA** (Apr 2026) — repository custom properties como claims en JWT, permite trust policies más granulares.

Mantener SHA pinning manual hasta que llegue workflow lockfile.

## Token format updates (Apr 27 — mid-May 2026)

GitHub está rotando el formato de `GITHUB_TOKEN` y GitHub App installation tokens. **Acción requerida**: ninguna — es backward-compatible. Si tu workflow inspecciona el token raw (raro), revisar.

## Workflow rerun limit

Desde Apr 2026: máximo **50 reruns** por workflow run. Relevante para flaky tests con auto-retry. Para CryptoDuels: si reactivamos CI con flaky tests, refactorizar antes de retry-loop.

## Checklist pre-reactivación CryptoDuels

Antes de hacer `git mv type-check.yml.disabled type-check.yml`:

- [ ] Todos los `uses:` con SHA pin + comment de versión
- [ ] `permissions:` declarado a nivel job (default `contents: read`)
- [ ] `concurrency:` con `cancel-in-progress: true` para PRs
- [ ] `timeout-minutes:` en cada job (≤ 10 para type-check, ≤ 15 para tests)
- [ ] Dependabot configurado para `github-actions` ecosystem
- [ ] Sin `pull_request_target` (no necesario, repo privado)
- [ ] Sin secretos hardcodeados, todos via `${{ secrets.NAME }}`
- [ ] Si usa OIDC: `id-token: write` solo en jobs que lo necesitan
- [ ] Workflow pasa `zizmor` antes de merge
