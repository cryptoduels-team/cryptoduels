<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# SBOM — <release or deployment>

Generated <YYYY-MM-DD> for <app/workspace @ version>. Format: CycloneDX 1.6
(JSON). Tool: `@cyclonedx/cdxgen` or `syft`, run per workspace.

## Workspaces

| Workspace | Package manager | Lockfile | SBOM artifact |
|---|---|---|---|
| `apps/web` | pnpm | `pnpm-lock.yaml` | `sbom-web.cdx.json` |
| `apps/worker` | pnpm | `pnpm-lock.yaml` | `sbom-worker.cdx.json` |
| `packages/shared` | pnpm | `pnpm-lock.yaml` | `sbom-shared.cdx.json` |
| `contracts` | npm + solc | `contracts/package-lock.json` | `sbom-contracts.cdx.json` |

## Generation

```bash
npx -y @cyclonedx/cdxgen -o sbom-web.cdx.json apps/web
npx -y @cyclonedx/cdxgen -o sbom-worker.cdx.json apps/worker
```

For contracts, include compiler and toolchain components (solc, hardhat,
forge) — supply-chain of the build matters as much as runtime deps.

## Provenance review

| Check | Cadence | Evidence |
|---|---|---|
| Every direct dep has a published source (registry repo field verified) | on admission + quarterly | link in `docs/dependencies.md` |
| Lockfile integrity (no `file:`/git tarball deps outside policy) | every PR | CI dependency-watch hook |
| Known-vulnerability scan (npm audit / OSV) | daily CI | scan report attached to PR when red |
| License policy (no GPL/AGPL in MIT/AGPL-boundary code, per `docs/SECURITY.md`) | on admission | admission ADR |
| Maintainer/bus-factor check on fund-adjacent deps | quarterly | notes in `docs/dependencies.md` |

## Components inventory (summary)

| Component | Version | License | Source | Direct/transitive | Notes |
|---|---|---|---|---|---|
| <name> | <ver> | <spdx> | <registry URL> | <D/T> | <fund-adjacent? pinned?> |

Keep the full machine-readable list in the attached `.cdx.json`; this table
only tracks components a human reviewed or that touch funds, chain, or auth.

## Attestation

- Built by: <CI run URL or person>
- Reviewed by: <name> — date: <YYYY-MM-DD>
- Distribution: attach SBOM to release artifacts; retain for the CRA
  vulnerability-handling period.
