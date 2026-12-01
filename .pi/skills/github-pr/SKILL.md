---
name: github-pr
description: >
  Create high-quality Pull Requests with conventional commits and proper descriptions.
  Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests.
metadata:
  author: gentleman-programming
  version: "1.12"
  gh_cli: ">=2.106.0"
verified: 2026-12-01
scope: root
auto_invoke:
  - "Trigger: When creating PRs, writing PR descriptions, or using gh CLI for pull requests"
---

## When to Use

- Creating a new Pull Request
- Writing PR titles and descriptions
- Preparing commits for review
- Using `gh pr create` command

---

## CryptoDuels Conventions (CRITICAL — read first)

**Branches** — NEVER work on `main`. One branch per change:

```
feat/<short-name>         New feature
fix/<short-name>          Bug fix
refactor/<short-name>     Refactor (no behavior change)
chore/<short-name>        Tooling, deps, config
```

Ese prefijo es el que usan las ramas reales del repo (`feat/queue-entry-payments`, `fix/axiom-monitors-live`). Los despachos automáticos usan `cryptoduels-team/<task>`; no los renombres.

**Allowed scopes** — fuente única: el `scope-enum` de `.commitlintrc.json`. Hoy incluye los de dominio (`contracts vault resolver worker ws frontend lobby games wallet shared deploy`) y los de tooling (`pi hooks skills tooling lint bdd deps review openspec spec repo web`). No copies la lista aquí ni en otro sitio: si tu cambio no encaja en ningún scope, pregunta antes de inventar uno.

**Fuente de verdad del commit**: `commitlint ^21.2.4` (`@commitlint/config-conventional` + reglas locales) validado por `simple-git-hooks`. El hook GGA es una segunda barrera, no la definición.

**Commit attribution rule** (global `AGENTS.md`):

> NEVER add `Co-Authored-By: Claude` or any AI attribution to commits or PR bodies. Conventional commits only.

**Review gate before merge** — run `/enterprise-review` or `/pr-review-toolkit:review-pr`.

**El PR es el único camino**: `hooks-guard` deniega en duro el push a `main` y los secretos en el diff. No se negocia, no se rodea y no hay `--no-verify` que lo desbloquee — si algo no pasa, se arregla en la rama. El formato no se discute en prosa ni en el PR: no es trabajo del agente, `biome` lo resuelve.

---

## GGA Hook (Gentleman Guardian Angel v2.8.1)

The GGA pre-commit hook enforces Conventional Commits at write time. Key rules:

- **Scope must be a single token** — no commas allowed. `fix(skills,docs)` is rejected; use `fix(skills)` or split into two commits.
- **Scope must match** one of the allowed scopes above. An unknown scope fails immediately.
- **Type must be one of** (`.commitlintrc.json` `type-enum`): `feat fix chore docs style refactor perf test build ci revert`
- The hook fires on every `git commit` — there is no bypass in normal workflow.

If the hook rejects your commit, fix the message and re-run. Do NOT use `--no-verify`.

---

## Critical Patterns

### PR Title = Conventional Commit

```
<type>(<scope>): <short description>   ← max 72 chars total
```

```
feat     New feature                fix      Bug fix
docs     Documentation              refactor Code refactoring
test     Adding tests               chore    Maintenance
perf     Performance improvement    ci       CI/CD changes
build    Build system               style    Formatting only
```

**72-char limit**: keep titles scannable in GitHub lists and `git log --oneline`. If you exceed it, shorten the description — not the type or scope.

> **Squash merge note (2026)**: CryptoDuels squash-merges. The PR title becomes the commit on `main`, so it MUST follow Conventional Commits — that is what the changelog and `git bisect` will see.
>
> **Single-commit edge case**: if your branch has exactly one commit, GitHub may use the commit message instead of the PR title. Make BOTH conform, or squash locally before pushing.

### Breaking Changes

Two valid forms per the Conventional Commits 1.0.0 spec:

```bash
# Form 1 — ! shorthand in the prefix (sufficient for changelog tooling)
feat(contracts)!: replace VRF v1 with VRF v2

# Form 2 — BREAKING CHANGE footer (preferred for contracts — explains migration)
feat(contracts): upgrade VRF callback interface

BREAKING CHANGE: VRFCoordinatorV2.requestRandomWords() removed.
Migrate to VRFCoordinatorV2_5.requestRandomWords().

Closes #201
```

For contracts changes, prefer Form 2: the footer gives on-chain context and the migration path. Both forms trigger a MAJOR version bump in release tooling.

### PR Description Structure

> La plantilla real es `.github/PULL_REQUEST_TEMPLATE.md`. No inventes otra: copia sus secciones a `pr-body.md` y respétalas en el orden que tienen.

```markdown
# Summary
<!-- One-line description of what changed and why. -->

## What changed
- Bullet list of specific changes (code, config, deps).

## Why
<!-- Business or technical rationale. Link issue/ADR if applicable. -->

## Test plan
- [ ] `pnpm -w turbo run type-check` passes
- [ ] `pnpm biome check` passes on touched files
- [ ] Relevant unit tests run and pass (`pnpm vitest run`)
- [ ] No new lint warnings introduced

## Verification evidence
<!-- Evidence, not a claim. One block per main change:
- How it runs: exact command or click path (Deposit -> 5 -> approve -> confirm)
- What was observed: exit code, log line, on-screen message, DB row, WS message
- Artifact: screenshot path, test name, pasted output
- Counter-case: which input was rejected and what stayed intact -->

## Rollback plan
<!-- How to revert if this breaks prod: exact command or upgrade, state to verify
reverting, and who approves. Critical paths (contracts/, apps/worker/, wallet/, auth/,
shared constants, workflows, hooks) add the SLI to watch: metric, threshold and window. -->
```

Bloques que no son opcionales en este repo:

- **`## Verification evidence` vacío bloquea la review**: `/enterprise-review` lo exige en R0 (paso 0.0). Evidencia —comando ejecutado, salida, artefacto, contra-caso—, no una afirmación de que funciona.
- **`## Rollback plan` obligatorio** si el PR toca `contracts/`, `apps/worker/`, `wallet/`, auth, constantes compartidas, `.github/workflows` o hooks. Incluye la SLI a vigilar (métrica, umbral, ventana).

Añade solo cuando aporte: `## Screenshots` (UI), `## On-chain impact` (storage layout, upgrade safety, gas delta), `## Exception: size` (ver gate de tamaño).

Fuera del cuerpo: `Closes #123` para el issue (cierra al mergear a la default branch) y la referencia a PRs/skills relacionados (`/chained-pr`, `/enterprise-review`) como línea final.

### PR Size Gate

| LoC changed | Action |
|-------------|--------|
| ≤ 400 | Merge as single PR |
| 401–800 | Acceptable with justification in `## Risks / Rollback` |
| > 800 | Split via `/chained-pr` skill (stacked PRs) |
| Skills / docs only | No hard cap — low risk, skip split |

> The 400-LoC guideline applies to **code**. Skills, documentation, and generated files are exempt.
> If you must ship > 800 LoC of code in one PR, add `## Exception: size` and explain why splitting is impractical.

> **Native Stacked PRs (Jul 30, 2026)**: gh now ships a native stacked-PR workflow via the `gh-stack` extension. It supersedes manual `/chained-pr` for most workflows — branches are automatically linked and reviewed as a stack. Use `gh-stack` for stacked PRs; fall back to `/chained-pr` only when stack features conflict with review focus. See `references/push-rules-path-exceptions-in-rulesets-a.md` for details.

### Atomic Commits Inside the Branch

```bash
# Good: one logical change per commit
git commit -m "feat(vault): add deposit accounting"
git commit -m "feat(vault): emit Deposited event"
git commit -m "test(vault): cover deposit edge cases"

# Bad: kitchen-sink commit
git commit -m "vault stuff"
```

Even though we squash on merge, atomic commits help reviewers read history during review.

---

## Code Examples

### Basic PR — body via `--body-file` (Windows Git Bash compatible)

> **gh ≥ 2.100: `-m` es `--milestone`.** Ya NO añade párrafos al body del PR (conflicto verificado en calle 2026-09-16). Para el body: escribe un fichero markdown y pásalo con `--body-file`. `--body "texto de una línea"` es válido para bodies cortos.

```bash
gh pr create \
  --title "feat(vault): add USDC deposit flow" \
  --body-file pr-body.md
```

Con el body en `pr-body.md`:

```markdown
## Summary
- Add USDC deposit accounting in DuelVault

## Changes
- DuelVault.deposit(): exact-amount transfer + balance update
- New Deposited event for off-chain indexing

## Test plan
- [x] Unit tests in test/vault/deposit.ts
- [x] Saigon dry-run with 1 USDC

Closes #42
```

> **Why not HEREDOC?** On Windows Git Bash, HEREDOC combined with `$(...)` and parentheses in the body is unreliable — the shell may fail to close the subshell or produce garbled output. A body file is portable and explicit. (`git commit -m` keeps working — the `-m` clash is only with `gh pr create`.)

### PR with many sections

Body en `pr-body.md` (mismo patrón `--body-file`):

```markdown
## Summary
- Add Higher/Lower as third instant game type

## Changes
- contracts/games/HigherLowerResolver.sol — VRF-driven resolution
- apps/worker: new game type in matchmaking
- apps/web/games/higher-lower: UI + animations

## Test plan
- [x] Hardhat tests including VRF callback paths
- [x] Worker vitest covers matchmaking enqueue
- [x] Saigon end-to-end duel verified

## On-chain impact
- New resolver, NO storage changes to existing contracts
- Operator role granted via setResolver(...)

## Risks / Rollback
- Rollback: redeploy previous resolver address in operator config (no storage migration needed)

Closes #87
```

```bash
gh pr create \
  --title "feat(games): add higher-lower resolver" \
  --body-file pr-body.md
```

### Draft PR (work in progress, no review yet)

```bash
gh pr create --draft \
  --title "feat(ws): scaffold heartbeat protocol" \
  --body "WIP — opening early to get feedback on the message envelope."
```

### PR with reviewers, labels, assignee

```bash
gh pr create \
  --title "fix(resolver): guard late VRF callbacks" \
  --body "- Reject VRF callbacks that arrive after the duel is closed" \
  --assignee @me \
  --reviewer teammate1,teammate2 \
  --label "bug,security"
```

### Qué checks corren de verdad en un PR (desde 2026-11-11)

El CI de CryptoDuels es **schedule-only**: 22 de los 23 workflows de `.github/workflows` se disparan solo por `schedule` (`cron '0 3 */4 * *'`, una pasada completa cada 4 días) más `workflow_dispatch` bloqueado por `_policy-guard.yml`. La única excepción es `type-check.yml`, que sí corre en `pull_request` a `main` pero **filtrado por paths**: `apps/web/**`, `apps/worker/**`, `packages/shared/**`, `tsconfig*`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`.

Consecuencias directas para el flujo de PR:

- **No esperes checks que nunca van a aparecer**: un PR que solo toca `contracts/`, docs o skills no dispara ningún workflow. `gh pr checks --watch` se queda colgado hasta el timeout.
- **La evidencia es local**: `pnpm ci:local` es el gate completo (AGENTS.md) y lo que se pega en `## Verification evidence`. Los workflows son la red de seguridad de la rama, no la del PR.
- **Auto-merge**: solo tiene sentido cuando hay checks requeridos; si el PR no dispara ninguno, la puerta real es la review humana + `/enterprise-review`.

### Auto-merge: behavioral change (2026-03-25, BREAKING)

gh CLI no longer allows enabling auto-merge until **ALL** required checks have passed.
Previously you could enable auto-merge preemptively; now the button is disabled until every CI check is green.

**Impact**: do not rely on auto-merge being available before CI passes. Wait for checks, then merge.

### Auto-fill from commits/branch (quick PRs)

```bash
# --fill           : title + body from the most recent commit
# --fill-first     : title + body from the FIRST commit on the branch (often more meaningful)
# --fill-verbose   : adds full commit log to the body
gh pr create --fill-first
```

Use `--fill-first` only when your first commit is already a clean conventional commit with a useful description.

### Copilot code review (gh CLI ≥ 2.89.0)

```bash
# Add Copilot as a reviewer in addition to humans
gh pr edit <num> --add-reviewer @copilot
```

Copilot is available as a reviewer option on all plans that include Copilot code review.

### Copilot code review — customization & config (Jul 17, 2026)

Copilot code review now supports **customization and configurability** improvements. Reviewers can configure review parameters via `--context`, `--ruleset`, and custom review prompts through the PR review template. Useful for CryptoDuels: create a review rule set that enforces GGA rules (security headers, CSP, WS validation) as part of every PR review.

### Read repo files without cloning (gh CLI ≥ 2.95.0)

New preview commands let agents inspect repository content without a full checkout:

```bash
# Read a single file to stdout
gh repo read-file README.md --repo cryptoduels-team/cryptoduels

# Read from a specific branch, tag, or commit
gh repo read-file contracts/Vault.sol --ref feat-vault-upgrade --repo cryptoduels-team/cryptoduels

# Write to disk (use --clobber to overwrite)
gh repo read-file packages/shared/types.ts --output ./types.ts --repo cryptoduels-team/cryptoduels

# List directory entries
gh repo read-dir apps/web/src/wallet --repo cryptoduels-team/cryptoduels

# Scriptable output
gh repo read-file contracts/Vault.sol --json path,object,oid --repo cryptoduels-team/cryptoduels
```

Both commands default to the repository's default branch, accept `--ref` to target any branch/tag/commit, and support `--json`, `--jq`, and `--template` for scripting. Useful for pre-flight checks before creating a PR (e.g., reading CODEOWNERS, existing types, or config).

### Issue 2.0 — types, sub-issues, relationships (gh CLI ≥ 2.94.0)

GitHub's advanced issue features are now available in `gh issue`:

```bash
# Set issue type when creating
gh issue create --title "..." --type Bug

# Link sub-issues
gh issue edit 100 --add-sub-issue 123
gh issue create --parent 100

# Track blocking relationships
gh issue edit 123 --add-blocking 300
gh issue create --blocked-by 200
```

Issue types and sub-issues require GitHub.com or GHES 3.17+. Relationships require GHES 3.19+.

### GitHub Discussions (gh CLI ≥ 2.94.0, preview)

New `gh discussion` command set for working with GitHub Discussions:

```bash
gh discussion list            # list all discussions
gh discussion view 123 --comments   # view with comments
gh discussion create            # create a new discussion
gh discussion edit 123          # edit a discussion
gh discussion comment 123       # comment on a discussion
```

Preview — subject to change without notice.

### Copilot CLI in Actions — no PAT needed (Jul 2, 2026)

Copilot CLI can now run in GitHub Actions using the built-in `GITHUB_TOKEN` instead of a personal access token:

```yaml
jobs:
  copilot-review:
    permissions:
      contents: read
      copilot-requests: write  # required for Copilot CLI
    steps:
      - uses: actions/checkout@v4
      - name: Run Copilot CLI review
        run: copilot review --prompt "Check CSP headers"
```

**Impact**: no more PAT stored as `secrets.COPILOT_TOKEN`. The `GITHUB_TOKEN` is scoped to the repository, auto-rotated per-job, and auditable. Requires org-level policy "Allow use of Copilot CLI billed to the organization" enabled (default if existing "Copilot CLI" policy is enabled).

### Dependabot default package cooldown (Jul 14, 2026)

Dependabot now waits **3 days** after a new release before opening a version update PR. This default cooldown prevents merging compromised or broken releases the moment they ship. **Security updates still open immediately** — only version updates are delayed.

**CryptoDuels impact**: version bump PRs (e.g., `pnpm upgrade` for React, Next.js) will now take 3+ days to surface. If you need immediate updates, override with `cooldown` option in `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    # cooldown: 0  # opt out (not recommended for production)
    # cooldown: 7  # custom 7-day window
```

### gh skills — code review agent skill (v2.97.0, security-fixed in v2.102.0)

gh v2.97.0 introduces `gh skills preview` — a code review agent skill that can be invoked from the CLI. Combined with Copilot automations (see above), this enables comment-triggered review workflows.

```bash
# Preview available agent skills
gh skills preview

# Use in CI/CD alongside Copilot automations
gh pr edit <num> --add-reviewer @copilot
```

This complements the existing `/enterprise-review` workflow — use `gh skills` for lightweight automated checks and `/enterprise-review` for deep adversarial review.

> **Security**: GHSA-qcwj-mr2r-2cx7 (option injection via `gh skill search`) is fixed in v2.102.0+. Do not use `gh skill install` from search results on older versions.

---

## Security — gh CLI ≥ 2.106.0 (CRITICAL — update immediately)

**Minimum version: `≥2.106.0`** (última release estable, 2026-11-25). El suelo duro sigue siendo v2.102.0 — las 4 CVEs de abajo — pero v2.106.0 corrige 7 GHSAs (sección de abajo) que alcanzan a `gh repo read-file` y a los flujos `gh skill`, comandos que esta skill usa en el pre-flight de PR. v2.105.0 sigue siendo compatible (2.106.0 es incremental, sin breaking declarado), pero por debajo de 2.106.0 el flujo de pre-flight de esta skill corre con el advisory de `gh repo read-file` sin corregir. Verifica con `gh version` antes de cualquier PR workflow que descargue artefactos de CI o verifique atestaciones.

### v2.106.0 — 7 GHSAs (2026-11-25 — actualizar a ≥2.106.0)

Corrige 7 advisorys de seguridad; la recomendación del maintainer es actualizar "as soon as possible":

| GHSA | Impact |
|------|--------|
| [GHSA-45h6-2fh4-pr93](https://github.com/advisories/GHSA-45h6-2fh4-pr93) | Escape sequences no neutralizadas en `gh repo read-file`/`gh api` — contenido de repo malicioso puede inyectar secuencias de terminal al leer ficheros en el pre-flight de PR |
| GHSA-4946-22jg-pg7m, GHSA-5v78-vjjq-j2fj, GHSA-3j6c-526c-w465, GHSA-mjfw-qpmw-c8p9 | Terminal control characters en el logging verbose y en `gh skill install`/`search`/`update` |
| [GHSA-q2rq-2r2v-2jm5](https://github.com/advisories/GHSA-q2rq-2r2v-2jm5) | `gh skill update` podía instalar un skill de otro repo reutilizando el nombre |
| [GHSA-mrhx-xw2w-4289](https://github.com/advisories/GHSA-mrhx-xw2w-4289) | Exposición de cookies de localhost en `gh codespace jupyter` |

**Impacto en CryptoDuels**: `gh repo read-file` es el comando de pre-flight que enseña esta skill (leer CODEOWNERS, tipos existentes, config antes de crear un PR). En <2.106.0 un nombre de fichero o ruta con secuencias de escape podría manipular la terminal. Los flujos `gh skill` documentados arriba son inseguros en install/search/update por debajo de 2.106.0.

**Action**: `gh version` → debe reportar ≥ 2.106.0. Si no, actualiza antes de cualquier PR workflow.

> Fuente: [gh CLI v2.106.0 — releases](https://github.com/cli/cli/releases)

### v2.102.0 — 4 CVEs (1 CRITICAL, 2 HIGH, 1 MEDIUM — suelo duro)

Released 2026-09-30. Fixes four security vulnerabilities that directly affect CI/CD pipelines using `gh` to download artifacts and verify attestations:

| CVE | Severity | Impact |
|-----|----------|--------|
| [GHSA-39wj-f2f4-978v](https://github.com/cli/cli/security/advisories/GHSA-39wj-f2f4-978v) | CRITICAL | Symlink attack via `gh release download`, `gh run download`, `gh repo read-file --output`, `gh attestation download` — remote content written to unintended local file when destination contained symbolic links |
| [GHSA-4mq3-hpgx-9cx8](https://github.com/cli/cli/security/advisories/GHSA-4mq3-hpgx-9cx8) | HIGH | Case-insensitive branch matching in `gh attestation verify` — an attestation from a branch whose name differs only in case could satisfy a policy |
| [GHSA-qcwj-mr2r-2cx7](https://github.com/cli/cli/security/advisories/GHSA-qcwj-mr2r-2cx7) | MEDIUM | Option injection via `gh skill search` — search results passed to `gh skill install` without separator could inject installer options |
| [GHSA-wjmr-j3rp-mh2g](https://github.com/cli/cli/security/advisories/GHSA-wjmr-j3rp-mh2g) | HIGH | Prefix match bypass in `gh attestation verify --signer-workflow` — only matched start of signing cert identity, allowing different workflow in same repo to pass |

**CryptoDuels supply chain impact**:

- **CI artifact download**: `gh run download` is used in PR workflows to pull build artifacts from previous steps. The symlink attack (GHSA-39wj-f2f4-978v) means a malicious commit could redirect downloads. **Never use `gh run download` in a context where untrusted content could be present.**
- **Attestation verification**: if you use `gh attestation verify` for SBOM or supply chain integrity, GHSA-4mq3-hpgx-9cx8 and GHSA-wjmr-j3rp-mh2g could bypass branch/workflow policies.
- **Skill installs**: `gh skill install` from search results is safe only on ≥2.102.0.

**Action**: `gh version` → debe reportar ≥ 2.106.0 (recomendación actual); ≥ 2.102.0 es el suelo duro absoluto.

### v2.101.0 — Linux package signing key rotation

gh v2.101.0 rotated the APT/RPM Linux package repository signing key (new PGP fingerprint: `7F38BBB59D064DBCB3D84D725612B36462313325`). Linux users who installed `gh` before 2026-04-08 and haven't refreshed their keyring may see update failures. Follow the [key rotation guidance](https://github.com/cli/cli/issues/13118). Windows/macOS/Homebrew users are unaffected.

Other v2.101.0 changes: `gh auth login`/`refresh` now copies OAuth device codes to clipboard by default; repository clones now use API SSH URLs.

### Historical — v2.97.0 (4 CVEs, superseded by v2.102.0)

gh v2.97.0 fixed 4 security vulnerabilities. These are **also fixed in v2.102.0** — no need to address separately once on ≥2.102.0:

| CVE | Severity | Impact |
|-----|----------|--------|
| GHSA-3m3g-3wcr-px46 | CRITICAL | Escape-sequence injection via `gh pr diff`, `gh release download`, `gh gist view`, `gh skills preview`, and others |
| GHSA-4fjg-2h4q-fwg3 | CRITICAL | URL path injection — values with URL path metacharacters could alter request paths |
| GHSA-cg6r-mpgc-h9mm | HIGH | Auth token leak — `gh auth status` prints a portion of the token |
| GHSA-mm27-mwq9-fr5g | HIGH | Attestation bypass — `gh attestation verify` builds matcher from `--signer-repo`/`--signer-workflow` without escaping regex metacharacters |

### v2.98.0 — CRITICAL: codespace port forward (CRITICO — actualizar inmediatamente)

gh v2.98.0 introduces a new security vulnerability affecting `gh codespace ports forward`:

| CVE | Severity | Impact |
|-----|----------|--------|
| GHSA-vfhh-p7hm-pxfh | CRITICAL | Forwarded port binds to all network interfaces by default, not just localhost. Users of `gh codespace ports forward` must update to v2.98.0 as soon as possible. |

Source: [GitHub Security Advisory](https://github.com/cli/cli/security/advisories/GHSA-vfhh-p7hm-pxfh)

---

## Tokens, `--attach` y `gh repo delete` (v2.103.0 → v2.104.0)

### OAuth tokens con expiración y auto-refresh (v2.103.0, preview)

`gh` puede guardar un access token corto + refresh token rotatorio y refrescarlo solo:

```bash
gh auth login --expiring                       # solo esta sesión
gh config set expiring_credentials enabled     # preferencia global
gh auth status                                 # muestra si es refrescable y cuándo caduca
gh auth token                                  # refresca si hace falta y lo imprime
```

**Regla para scripts, agentes y hooks de este repo**: nunca caches la salida de `gh auth token`. Un script que la guarda en una variable o fichero acabará usando un token caducado. Los tokens inyectados por `GH_TOKEN` / `GITHUB_TOKEN` **no se refrescan nunca**: su caducidad la gestiona quien los emite, no `gh`.

Follow-ups que ya están en el canal estable:

| Versión | Fix |
|---|---|
| v2.103.1 | `gh auth login` sugiere `--expiring` cuando no hay preferencia fijada |
| v2.103.2 | `--attach` acepta GitHub App installation tokens; el servidor decide cuáles (desbloquea adjuntar evidencia QA desde Actions) |
| v2.103.3 | `gh auth status --no-refresh` explica el token expirado en vez de imprimir un estado vacío |
| v2.104.0 | `gh auth status` muestra los errores de rate-limit / servidor / red subyacentes |

Si usas HTTPS como protocolo git, `gh auth setup-git` hace que `gh` actúe de credential helper y refresque el token (con git ≥ 2.46 recomendado, ver nota de la release).

> Fuente: [gh CLI v2.103.0](https://github.com/cli/cli/releases/tag/v2.103.0) y tags v2.103.1–v2.104.0.

### `gh repo delete` y forks privados (v2.104.0 — irreversible)

Borrar un repo privado o interno borra también sus forks, y `--yes` ya **no** basta: hay que aceptar el borrado en cascada explícitamente, o el comando se queda esperando confirmación.

```bash
gh repo delete cryptoduels-team/cryptoduels --yes --accept-cascading-deletion-of-private-forks
```

Esto cae de lleno en la tabla "Cuándo parar y preguntar" de `AGENTS.md`: acción irreversible → confirmación humana explícita antes de ejecutar. Ni script ni agente lo lanzan por su cuenta.

> Fuente: [gh CLI v2.104.0](https://github.com/cli/cli/releases/tag/v2.104.0).

### `pull_request_target` bloqueado por defecto (2026-12-02)

Desde el **2026-12-02** GitHub Actions bloquea por defecto los eventos `pull_request_target` en repos públicos, salvo que una Actions event policy lo permita explícitamente. Motivo: `pull_request_target` corre en el contexto del repo base y con sus secretos; si ejecuta código del fork, ese código puede comprometer el pipeline. Repos privados e internos no se ven afectados. Los brownouts de aviso (9 y 16 nov, 16:00–18:00 UTC) ya pasaron.

**CryptoDuels**: ninguno de los workflows de `.github/workflows` usa `pull_request_target` — mantenlo así. Si algún día hace falta comentar en PRs de forks, declara la excepción en la event policy y limita el alcance con workflow file targeting; no lo añadas "porque otros repos lo hacen".

> **actions/checkout v7.0.0** (publicado 2026-06-18) bloquea el checkout de PRs de fork en `pull_request_target` y `workflow_run`: el guard de "unsafe PR" ya no se salte con `ref` — el fork-head no llega al job ni como fallback. Los workflows de este repo solo disparan por `schedule`, `workflow_dispatch` y `pull_request` a `main` (PRs del propio repo), así que v7 no rompe nada aquí; si migran workflows a eventos de forks, asumen que el código del fork NO se descarga.
> Fuentes: [actions/checkout v7.0.0 — "block checking out fork pr for pull_request_target and workflow_run" (PR #2454)](https://github.com/actions/checkout/releases/tag/v7.0.0) · [GitHub Changelog — pull_request_target blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/).

### SLSA v1.2 — Approved, con Source Track

SLSA v1.2 está aprobado como especificación (Community Specification License 1.0) y añade el **Source Track**: niveles para el proceso de desarrollo de la fuente (L2 = historia y provenance; L3 = enforcement continuo de controles técnicos), además de los controles de build del Build Track. Afecta a quién verifica atestaciones en este repo: `gh attestation verify` es el punto de verificación del Build Track; las garantías de Source Track (historia, revisión, CI) son responsabilidad de las políticas del repo — branch protection, `hooks-guard`, `STATUS:` gate — y no de una tool.

> Fuente: [SLSA v1.2 — What's new](https://slsa.dev/spec/v1.2/whats-new)

---

## Features — gh CLI ≥ 2.105.0

### `gh event` — esperar reviews y checks sin polling (v2.105.0, preview)

El repo tiene 23 ficheros en `.github/workflows` (22 gatillables + `_policy-guard.yml` reutilizable). Hasta ahora esperar un review o un check significaba `gh pr checks --watch` o un bucle de `gh pr view --json`, y cada agente esperando el mismo PR multiplicaba las llamadas a la API. `gh event listen` abre una conexión al stream de eventos (SSE) y sale al primer evento:

```bash
# Esperar el review de un humano o de @copilot
gh event listen \
  --resource https://github.com/cryptoduels-team/cryptoduels/pull/NUMBER \
  --event com.github.pull_request.review.submitted.v1 --timeout 30m

# Esperar a que termine el check suite y leer la conclusión
gh event listen \
  --resource https://github.com/cryptoduels-team/cryptoduels/pull/NUMBER \
  --event com.github.pull_request.check_suite.status.changed.v1 \
  --jq .data.conclusion

# Gestionar suscripciones persistentes
gh event subscription list
gh event subscription create | view | delete
```

- Por defecto sale al primer evento; `--count N` espera varios y `--follow` sigue escuchando.
- Cubre reviews enviadas, cambios de estado/head del PR, conflictos de merge y check suites completadas (un evento por check suite).
- Salida: objetos CloudEvent JSON; `data.api_url` apunta al recurso que cambió.
- No necesita endpoint webhook público: sirve aunque el agente corra en un portátil.
- **Ojo en este repo**: el evento de check suite solo llega si el PR disparó `type-check.yml` (ver "Qué checks corren de verdad" arriba). El evento de review sí funciona siempre — es el caso de uso real aquí.

**Línea de carga**: no es una ruta de runtime del producto — no escala con miles de jugadores ni toca `apps/web`/`apps/worker`. Lo que escala es el *número de agentes esperando el mismo PR*: con polling cada agente repite la pregunta "¿cambió algo?" y quema presupuesto de rate limit en respuestas vacías; con SSE hay una suscripción por recurso y el agente duerme hasta que hay trabajo. Un solo watcher por PR, no uno por agente.

> **Preview**: GitHub Event Streams requiere estar aprobado en la waitlist (https://gh.io/event-streams-signup); disponible en todos los planes una vez aprobado. Si el repo no está enrolado, `gh event` no funciona: vuelve a `gh pr checks --watch` (bloquea la terminal hasta que todos los checks terminan) o a `gh pr view --json statusCheckRollup`.
>
> Fuente: [gh CLI v2.105.0](https://github.com/cli/cli/releases/tag/v2.105.0) · [GitHub Event Streams is now in preview](https://github.blog/changelog/2026-11-17-github-event-streams-is-now-in-preview/) · [Docs](https://docs.github.com/en/integrations/how-tos/using-github-event-streams)

### `gh pr checkout --worktree PATH` (v2.98.0)

Checkout a PR into a git worktree:

```bash
gh pr checkout 12 --worktree ../wt-feature
```

Useful for parallel review of stacked PRs in separate worktrees.

### `gh search issues --search-type semantic|hybrid` (v2.98.0)

Semantic and hybrid search for issues:

```bash
gh search issues --search-type semantic "memory leak in worker"
gh search issues --search-type hybrid "VRF callback timeout"
```

Useful for finding related issues or tracking PRs by semantic similarity.

---

## `gh pr attach` / `gh issue attach` — Local Media Upload (v2.99.0, fixed in v2.102.0)

Attach local images and videos directly to PRs, issues, and comments:

```bash
# Attach a screenshot to a PR body
gh pr edit 42 --body-file pr-body.md
gh pr comment 42 --body "QA visual check:" --attach ./screenshot.png

# Attach to an issue
gh issue comment 100 --attach ./repro-video.mp4

# Attach multiple files
gh pr comment 42 --attach ./before.png --attach ./after.png
```

**How it works**: `--attach` uploads the local file, rewrites Markdown image references to the uploaded URL, and appends the content to the target. Supports images (png, jpg, gif, webp) and videos (mp4, mov, webm).

**CryptoDuels use case**: Attach QA visual evidence (screenshots, screen recordings) directly to PRs during `/enterprise-review` or `/qa-visual` runs. No need to upload to external hosting — the media lives in the GitHub comment permanently.

> **Note**: `--attach` is available on `gh pr comment`, `gh issue comment`, `gh pr edit`, and `gh issue edit`. Not available on `gh pr create` — attach after creation.

> **v2.102.0 fix**: `ghu_` tokens are now allowed for supported actors to attach files ([#14516](https://github.com/cli/cli/pull/14516)).

---

## `gh issue develop --worktree` — Issue Branch Worktree (v2.99.0)

Create a branch from an issue and check it out into a git worktree in one step:

```bash
# Create branch from issue and checkout into worktree
gh issue develop 100 --checkout --worktree ../wt-issue-100

# Combined with PR workflow
gh issue develop 100 --checkout --worktree ../wt-feature
# ... work on feature ...
gh pr create --title "feat(worker): fix VRF callback race"
```

**CryptoDuels use case**: When tackling issues from the backlog, spin up isolated worktrees instantly. Combined with `gh pr checkout --worktree`, enables parallel review of stacked PRs without branch-switching friction.

> Fuente: [gh CLI v2.99.0](https://github.com/cli/cli/releases/tag/v2.99.0)

---

## `gh config set api_host` — Experimental API Host Routing (v2.100.0)

Route `gh` API requests to a specific host (experimental):

```bash
# Point gh to a custom GitHub Enterprise instance
gh config set api_host github.mycompany.com

# Reset to default
gh config unset api_host
```

**CryptoDuels impact**: Primarily useful for enterprise/GHES environments. If CryptoDuels ever migrates to a private GitHub instance, this enables seamless `gh` CLI routing without environment variable hacks.

> Fuente: [gh CLI v2.100.0](https://github.com/cli/cli/releases/tag/v2.100.0)

---

## `gh webhook` — Official Webhook Extension (v2.100.0)

`gh webhook` is now an officially supported extension for managing GitHub webhooks:

```bash
# List webhooks for the repo
gh webhook list

# Create a webhook
gh webhook create --url https://worker.cryptoduels.com/webhook --events push,pull_request
```

**CryptoDuels use case**: Manage worker webhook configuration for GitHub events (CI triggers, deploy hooks) directly from the CLI without navigating the GitHub UI.

> Fuente: [gh CLI v2.100.0](https://github.com/cli/cli/releases/tag/v2.100.0)

---

## Reference material

El contenido de profundidad de este documento vive en [`references/push-rules-path-exceptions-in-rulesets-a.md`](references/push-rules-path-exceptions-in-rulesets-a.md): Push Rules — Path Exceptions in Rulesets (Aug 25, 2026), Native Stacked PRs (Jul 30, 2026 — supersedes manual /chained-pr), Copilot Cloud Agent Automations via Comments (Aug 3, 2026), Auto-merge in 2026 (BREAKING CHANGE), CODEOWNERS Quirk, Commands Cheat Sheet, Anti-Patterns, Quick Reference, Resources.
