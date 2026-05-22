# Security Hardening — GitHub Actions

> Referencia detallada de seguridad para workflows de CryptoDuels.
> Última actualización: 2026-05-22. Cuando reactivemos CI, estos patrones son obligatorios desde el día 1.

## SHA Pinning (obligatorio para third-party actions)

**Por qué**: Tags como `@v6` son MUTABLES. Un atacante que comprometa una action popular puede mover el tag a un commit malicioso. SHA es inmutable — para falsificarlo necesitarías una colisión SHA-1 en un payload Git válido.

**Provenance caveat**: Pinear SHA garantiza inmutabilidad de contenido pero NO de origen. Verifica que el SHA viene del repo oficial (no de un fork) — la plataforma no lo valida automáticamente.

**Formato canónico** (SHAs actualizados a mayo 2026):

```yaml
- uses: actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd # v6.0.2
- uses: actions/setup-node@<SHA> # v6  ← obtener de github.com/actions/setup-node/releases
- uses: pnpm/action-setup@8912a9102ac27614460f54aedde9e1e7f9aec20d # v6.0.5
```

El comentario trailing preserva legibilidad humana mientras el SHA bloquea el código exacto que auditaste.

**Provenance warning (marzo 2026)**: en la cadena del ataque a Trivy/aquasecurity, el SHA de `actions/checkout` fue modificado por un commit HUÉRFANO de un fork. El SHA era técnicamente válido pero **no pertenecía a ninguna rama del repo oficial** — GitHub marcaba el commit con un banner amarillo. Dependabot habría creado una PR de bump con ese SHA, y un revisor desatento la habría mergeado.

Regla derivada: al revisar PRs de Dependabot que tocan actions, verificar que el SHA del comentario corresponde al tag en `github.com/{org}/{action}/releases`. Un SHA que no aparece en ningún release tag es una señal de compromiso.

**Excepción aceptable**: Actions de `actions/*` mantenidas por GitHub en workflows internos no críticos. Para CryptoDuels (maneja USDC) → SHA pin SIEMPRE, incluido `actions/*`.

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

## `pull_request_target` — peligro extremo (Vector Mini Shai-Hulud Wave 4)

NUNCA uses `pull_request_target` con `ref: ${{ github.event.pull_request.head.sha }}` — checkout de código de fork no confiable corriendo CON SECRETOS = vulnerabilidad crítica conocida como "Pwn Request".

**La cadena real de ataque de TanStack (CVE-2026-45321, mayo 2026)**:

1. **Stage 1 — Pwn Request**: payload malicioso en orphaned commit de fork, disparado via `pull_request_target` que hace checkout del head no confiable
2. **Stage 2 — Cache poisoning**: el payload envenena el caché de Actions del runner (`actions/cache` key predecible)
3. **Stage 3 — OIDC token extraction**: el código malicioso extrae el OIDC token de la memoria del proceso del runner
4. **Stage 4 — SLSA bypass**: usa el OIDC robado para publicar paquetes con SLSA Build Level 3 válido vía Sigstore

**Resultado**: `npm audit signatures` retorna válido. Provenance attestation = válida. El paquete es malicioso.

**Implicación de seguridad profunda**: SHA pinning de actions protege la action misma. No protege si tu workflow usa `pull_request_target` incorrectamente y el código que ejecutas en ese runner puede exfiltrar el OIDC token. Las dos defensas son ortogonales.

**Defensas complementarias** (ninguna es suficiente por sí sola):
- No usar `pull_request_target` → elimina el vector de entrada
- Keys de caché no predecibles (incluir `github.run_id` o hash de contenido)
- Version cooldown 14 días → captura la ventana de detección del worm (< 7 días típicamente)
- `egress firewall` (en roadmap H2 2026) → bloquea C2 channel (Wave 4 usó Session protocol)

Para CryptoDuels: repo privado, 1-dev + AI. NO usar `pull_request_target` nunca — el riesgo es asimétrico y el caso de uso no existe en este proyecto.

## Static analysis tooling

| Herramienta | Qué hace | Cuándo usar |
|---|---|---|
| `zizmor` | Static analyzer para workflows YAML, detecta misconfiguraciones comunes | Pre-commit hook + CI cuando reactive |
| `pinact` | Convierte tags a SHA + valida pins | One-time sweep + cada upgrade |
| `gato-x` | Enumeración + attack tool (red team) | Auditoría externa |
| `allstar` (OpenSSF) | GitHub App que enforce políticas org-wide | Cuando crezca el equipo |

Para CryptoDuels solo: `zizmor` + `pinact` cuando reactive CI.

**zizmor novedades 2026**:
- v1.11.0+: integración IDE vía LSP — extensión oficial para VS Code en el Marketplace
- Soporte completo de YAML anchors (antes era best-effort — causaba crashes y findings erróneos)
- Produce SARIF vía `--format=sarif` → subir a GitHub Security tab con `github/codeql-action/upload-sarif`
- `dependabot-cooldown` rule: detecta bumps sin cooldown mínimo
- Trail of Bits colaboró en hardening del parser (mayo 2026)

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
- [ ] Dependabot configurado para `github-actions` ecosystem (ver bloque en SKILL.md)
- [ ] Sin `pull_request_target` (vector CVE-2026-45321 — no usar nunca)
- [ ] Sin secretos hardcodeados, todos via `${{ secrets.NAME }}`
- [ ] Si usa OIDC: `id-token: write` solo en jobs que lo necesitan
- [ ] Workflow pasa `zizmor` antes de merge
- [ ] **Post-Wave 4**: cooldown Dependabot actions bumps = 14 días (subir de 7)
- [ ] **Post-Wave 4**: cache keys incluyen hash no predecible (no solo `hashFiles`)
- [ ] `npm audit signatures` en pipeline — pero recordar: necesario, NO suficiente (ver `references/supply-chain-2026.md`)
