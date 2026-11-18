# Maintenance status (verificado 2026-11-16)

Tabla de señales de mantenimiento de la dependencia, retirada de `SKILL.md` para respetar
el budget de tokens. Veredicto de decisión en §12 de `SKILL.md`.

**Estado: SEGUIMOS — wrapper abstraccion implementado.**

| Señal | Valor | Fuente |
|-------|-------|--------|
| Última release | **v0.1.6** (13 oct 2026) | [npm time](https://registry.npmjs.org/sileo), [release v0.1.6](https://github.com/hiaaryan/sileo/releases/tag/v0.1.6) |
| Versión | 0.1.x (pre-1.0) | Sin estabilidad API garantizada |
| Maintainers | 1 (`hiaaryan`) | [GitHub contributors](https://github.com/hiaaryan/sileo/graphs/contributors) |
| Stars | 1 840 | [GitHub API](https://api.github.com/repos/hiaaryan/sileo) |
| Último commit | 2026-10-14 | [GitHub API `pushed_at`](https://api.github.com/repos/hiaaryan/sileo) |
| React 19 compat | peerDep `>=18` | Resuelto a `react@19.3.1` en `pnpm-lock.yaml` |
| Dep runtime | `motion ^12.34.0` → 12.43.0 | `pnpm-lock.yaml` |

## Criterio de reactivación

Sigue pre-1.0 y sin CHANGELOG de repo: el único changelog público es la página de releases.
Si v0.2.0 con breaking API emerge → migrar a Sonner. El wrapper
`apps/web/src/shared/lib/toast.ts` ya aisla el swap.
