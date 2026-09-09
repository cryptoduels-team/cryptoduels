---
title: Prefer Statically Analyzable Import Paths
impact: HIGH
impactDescription: Avoids broad bundles and over-traced files
tags: bundle, imports, static-analysis, output-tracing, performance
---

## Prefer Statically Analyzable Import Paths

Build tools (bundlers, Turbopack, output tracers) work best when import and file-system paths are obvious **at build time**. If you hide the real path inside a variable or compose it too dynamically, the tool either has to include a broad set of possible files, warn that it cannot analyze the import, or widen the bundle.

In Next.js server code, this also matters for **output file tracing** — `path.join(process.cwd(), someVar)` can widen the traced file set because Next.js statically analyzes `import`, `require`, and `fs` usage. A dynamic path keeps the bundler conservative and pulls extra files into the deployment.

**Incorrect (dynamic, non-analyzable path):**

```ts
// El bundler no puede saber que iconos importas
const iconName = props.icon // 'check' | 'cross' | 'menu'
const Icon = (await import(`@phosphor-icons/react/${iconName}`)).default

// Output tracing en Next.js — incluye TODO el directorio
import path from 'node:path'
import fs from 'node:fs/promises'

export async function loadConfig(env: string) {
  const file = path.join(process.cwd(), 'config', env, 'settings.json')
  return JSON.parse(await fs.readFile(file, 'utf8'))
  // ^ Next.js incluye config/** en el trace
}
```

**Correct (estatico y analizable):**

```ts
// Mapa explicito — el bundler ve exactamente que se usa
import CheckIcon from '@phosphor-icons/react/Check'
import CrossIcon from '@phosphor-icons/react/X'
import MenuIcon from '@phosphor-icons/react/List'

const ICONS = {
  check: CheckIcon,
  cross: CrossIcon,
  menu: MenuIcon,
} as const

const Icon = ICONS[props.icon]
```

```ts
// Configs como modulos estaticos
import devConfig from './config/dev/settings.json'
import prodConfig from './config/prod/settings.json'

const CONFIGS = { dev: devConfig, prod: prodConfig } as const

export function loadConfig(env: keyof typeof CONFIGS) {
  return CONFIGS[env]
}
```

**Cuando dynamic import SI tiene sentido:**

Si necesitas code-splitting genuino (componentes pesados que no siempre se usan), usa `next/dynamic` con un literal — no una variable interpolada:

```tsx
// OK — literal estatico, el bundler crea un chunk
const ChessBoard = dynamic(() => import('@/duels/games/chess/Board'), {
  ssr: false,
  loading: () => <BoardSkeleton />,
})
```

### Contexto CryptoDuels

- **Game plugins** (`duels/games/*`): mantener mapa estatico de games en `duels/games/registry.ts`, NO `import(\`./games/${gameType}\`)`. Esto preserva el trace correcto en Vercel y permite que Turbopack haga split por chunk.
- **Locales / RNS data**: importar JSON estatico en vez de leer del filesystem en runtime.
- **Iconos** (`@phosphor-icons/react`): siempre import directo — combina con `bundle-barrel-imports`.

Reference: [Next.js Output File Tracing](https://nextjs.org/docs/app/api-reference/config/next-config-js/outputFileTracingIncludes) | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/main/skills/react-best-practices)
