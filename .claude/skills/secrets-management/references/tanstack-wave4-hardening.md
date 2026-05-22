# Wave 4 — Hardening oficial post-incidente (TanStack, May 2026)

> Fuente: [tanstack.com/blog/incident-followup](https://tanstack.com/blog/incident-followup)
> Última actualización oficial: 2026-05-15.

## Resumen

El 11 de mayo de 2026, TanStack publicó un follow-up de hardening tras el incidente
CVE-2026-45321. Estos son los 5 cambios que desplegaron en sus pipelines de release.
Relevantes para CryptoDuels cuando se reactive CI (ver `project_ci_postponed.md`).

## Los 5 cambios concretos aplicados por TanStack

| # | Cambio | Razón |
|---|---|---|
| 1 | **Disabled pnpm cache** en el pipeline de release | El caché cruzó el boundary fork↔base — vector de envenenamiento principal |
| 2 | **Removed all caches** de los workflows afectados | Limpieza total; evaluando si se puede reintroducir con hardening adicional |
| 3 | **Pin every action to full commit SHA** (no a tags) | Un tag reescrito tiene el mismo blast radius que cache poisoning |
| 4 | **Enforced non-SMS 2FA** en npm y GitHub | 2FA ya era obligatorio, pero SMS seguía permitido — eliminado |
| 5 | **Removed all uses of `pull_request_target`** del CI | Root cause del pwn-request — sin este evento, el ataque no cruza el boundary |

## Aplicación a CryptoDuels

Cuando CI se reactive (`github-actions-templates`), aplicar preventivamente:

```yaml
# ANTES de escribir cualquier workflow nuevo:
# 1. Verificar que pull_request_target NO existe en ningún workflow
# 2. Pinear actions a SHA (no a v3, v4, etc.):
#    actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683  # v4.2.2

# 3. Bloquear pnpm store cache cross-PR:
- uses: actions/cache@v4
  with:
    path: ~/.pnpm-store
    key: pnpm-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}
    # NO usar restore-keys: que permita herencia cross-branch sin hash match exacto
```

> Ver `github-actions-templates` para el catálogo completo de workflow patterns hardened.

## Scope del incidente (referencia)

- **Solo afectado**: familia `router*` / `react-router*` / `react-start*` / `solid-router*` / `vue-router*`
- **CryptoDuels**: NO afectado (confirmado 2026-05-16 — ninguna de estas familias en `pnpm-lock.yaml`)
- **Propagación**: 160+ paquetes secundarios (Mistral AI, UiPath, OpenSearch...)

## Señal de compromiso persistente

Si algún runner instaló paquetes afectados entre 2026-05-11 19:20–19:26 UTC:

```bash
# macOS
ls ~/Library/LaunchAgents/com.user.gh-token-monitor.plist

# Linux
ls ~/.config/systemd/user/gh-token-monitor.service
```

Si existe: rotar TODOS los secrets accesibles desde ese runner (npm, AWS, GCP, GitHub, SSH).

## Fuentes

- [TanStack Hardening Followup](https://tanstack.com/blog/incident-followup)
- [TanStack Postmortem](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem)
- [Snyk: TanStack compromise analysis](https://snyk.io/blog/tanstack-npm-packages-compromised/)
- [CVE-2026-45321 NVD](https://nvd.nist.gov/vuln/detail/CVE-2026-45321)
