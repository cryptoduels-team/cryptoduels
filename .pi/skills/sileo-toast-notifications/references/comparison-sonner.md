# Sileo vs alternativas

Tabla comparativa completa retirada de `SKILL.md` para respetar el budget de tokens.
Veredicto de decisión resumido en §9 de `SKILL.md`.

| | Sileo | Sonner | React Hot Toast |
|---|---|---|---|
| Unique feature | SVG morphing + spring physics | shadcn/ui official, stacked | Battle-tested, minimal |
| Bundle size | ~motion dep (own `motion ^12` copy — ver §10 de `SKILL.md`) | ~11KB | ~5KB |
| Promise support | Yes | Yes | Yes |
| Dark mode | CSS variables or `fill` | Automatic + `richColors` | Manual |
| CSS vars customization | Yes (`--sileo-*`) | No | No |
| Status | Pre-1.0, stable (v0.1.6) | **Community default** | Stable |
| Last npm release | 2026-10-13 (v0.1.6) | Active | Stable |

**Choose Sonner** when you need battle-tested, actively-maintained. ~400% growth in 2026, shadcn/ui standard for React 19 + shadcn.

Alternativa preferente: [Sonner](https://sonner.emilkowal.ski/) — shadcn/ui official, API similar
(`toast.success`, `toast.promise`), stacked design, built-in ARIA. Migrar a Sonner = un solo
archivo (`apps/web/src/shared/lib/toast.ts`).
