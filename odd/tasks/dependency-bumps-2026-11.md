# Dependency bumps 2026-11 (mature subset) + lodash.omit advisory

Branch `chore/deps-mature-2026-11` off `origin/main`. PR #1638 is closed; Dependabot superseded it with #1640 (35 updates, open).

## Specs

S1. Only versions published **7 or more days** before 2026-11-09T12:00Z may enter. The gate is `scripts/hooks/check-new-deps.mjs` (7-day window) plus `minimumReleaseAge: 1440` in `pnpm-workspace.yaml`. No new `scripts/hooks/dependency-exceptions.txt` entries.

S2. Bumps to apply (measured ages):

| Manifest | Package | From | To | Age |
|---|---|---|---|---|
| root | `knip` | 6.44.0 | 6.44.1 | 9d |
| apps/worker | `jose` | ^6.2.12 | ^6.2.15 | 7d |
| apps/worker | `ws` | ^8.21.3 | ^8.22.1 | 9d |
| apps/web | `@vitejs/plugin-react` | ^6.1.2 | ^6.2.1 | 7d |
| contracts | `hardhat` | ^3.17.0 | ^3.21.2 | 10d |
| contracts | `hardhat-deploy` | ^2.0.26 | ^2.3.0 | 12d |
| contracts | `rocketh` | ^0.21.0 | ^0.26.2 | 12d |
| contracts | `@rocketh/deploy` | ^0.19.21 | ^0.22.5 | 12d |
| contracts | `@rocketh/node` | ^0.21.0 | ^0.22.4 | 12d |
| contracts | `@rocketh/proxy` | ^0.19.28 | ^0.21.6 | 12d |
| contracts | `@rocketh/read-execute` | 0.20.2 | 0.23.1 | 12d |
| contracts | `@rocketh/signer` | ^0.19.15 | ^0.20.4 | 12d |
| contracts | `@rocketh/viem` | ^0.19.15 | ^0.20.5 | 12d |
| contracts | `@nomicfoundation/hardhat-node-test-runner` | ^3.1.0 | ^3.1.2 | 17d |
| contracts | `@nomicfoundation/hardhat-viem` | ^3.0.9 | ^3.1.0 | 17d |
| contracts | `ws` | 8.21.3 | 8.22.1 | 9d |

S3. Explicitly **out of scope** (too fresh, 3-6 days): `next` 16.4.5, `@next/bundle-analyzer`, `eslint-config-next`, `@biomejs/biome` 2.6.5, `viem` 2.57.16, `vite` 8.3.6, `vitest` 5.1.0, `@vitest/coverage-v8`, `@tanstack/react-query*`, `@tanstack/react-virtual`, `motion`, `gsap`, `@playwright/test`, `undici` 7.30.2, `glob` 14.0.4, `@tailwindcss/postcss`, `@vercel/speed-insights`. Contracts keeps `viem` at 2.56.7 and packages/shared changes nothing.

S4. `effect` stays at `4.0.0-rc.115`. Its bump to 4.1.2 stable triggers the ADR-0009 review date and is its own feature (`effect-4-stable-adoption`).

S5. Override floors must not sit below the manifest range (`pnpm.overrides` replaces the declared specifier): `ws` `^8.21.3` -> `^8.22.1`, `nanoid` `^6.0.1` -> `^6.0.2`. The nanoid manifest already said `^6.0.2` while the override held resolution at 6.0.1 — the documented masking class.

S6. Add override `"lodash.omit": ">=4.18.0"` for GHSA-xxjr-mmjv-4gpg and GHSA-f23m-r3pf-42rh (prototype pollution in `_.unset`/`_.omit`/`_.pullAt`). Chain: `web > @sky-mavis/tanto-widget@0.0.5 > lodash.omit@4.5.0` — a **production** chain, unlike decompress. `lodash.omit@4.18.0` was published 2026-03-31 (222 days old), so it clears S1.

S7. `decompress` advisories (GHSA-mp2f-45pm-3cg9, GHSA-hrh2v-3x79xf, GHSA-h39j-r5qq-r9mm, GHSA-jwp9-9v96-94mx) keep their documented tolerance: no patched version exists upstream and they reach only the dev chain `subgraph > @graphprotocol/graph-cli@0.98.1`. Update the review-date comment so it does not read as unreviewed, and keep `.audit-allowlist.json` in sync.

S8. Documentation that must match reality after the bump: `docs/product/STACK.md` (class F: every version is read from a real `package.json`) and `docs/dependencies.md` (admission/exception register).

S9. Verification: `pnpm install` regenerates only `pnpm-lock.yaml`; then `pnpm ci:local`. Report every failed, skipped or pending check verbatim.

## Tasks

- T1 (S1-S5) Apply the manifest bumps and the override floors; regenerate the lockfile. Commit: `chore(deps): bump the mature subset of the dependabot group`.
- T2 (S6, S8) lodash.omit override plus the register row in `docs/dependencies.md`. Commit: `fix(deps): close the lodash.omit prototype-pollution advisory`.
- T3 (S7, S8) decompress tolerance re-dated with its decision recorded. Commit: `docs(deps): re-date the decompress tolerance and record why it stands`.
- T4 (S9) Full gate plus PR.

## Log

L1 (director, verbatim): "procede con este PR: chore(deps)(deps): bump the minor-and-patch group across 1 directory with 34 updates ... Eso, y con las advertencias de seguridad: [alerts #151 #148 #153 #152 #149 #150] ... Aplica mejores prácticas y estándares de la industria 2026"

L2 (director, decisions): scope = only the mature subset now, the fresh ones in about a week; `effect` separated into its own ODD feature with the ADR review; `decompress` tolerance kept with the review date advanced.

L3 (evidence, 2026-11-09): ejecución.
- `@vitejs/plugin-react` **no entró**: 6.2.1 se publicó 2026-11-02T09:18 y el gate de pre-commit lo midió a 6,99 días (faltaban ~50 minutos). Se retiró del lote en vez de añadir excepción.
- `jose` y `ws` quedaron con **pin exacto**: con caret, el gate resuelve la última versión del rango (jose 6.2.16, ws 8.22.2), publicadas horas antes. El manifiesto ahora dice lo que el lockfile tiene.
- `.knip-baseline.json` regenerado: knip 6.44.1 se niega a comparar hallazgos entre versiones. Añade 10 exports de `apps/worker/tests/bdd-helpers*` (solo test) y retira un tipo que ya no existe.
- Commits: `68b59bcd` (bumps + suelos de override), `28ba707f` (lodash.omit), `cd89103d` (documentación y decompress), `7d1f530c` (baseline de knip).
- `pnpm audit --prod` limpio; `pnpm why -r lodash.omit` → 4.18.0; `pnpm install --frozen-lockfile` OK; gates `check-doc-classes`, `check-allowlist-expiry` y `check-new-deps` verdes.
