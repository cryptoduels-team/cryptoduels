# CryptoDuels — Stack Tecnológico

> **Status: normative** · **Clase F** · Versión **2.2** · 2026-11-09
>
> **Cómo se verifica este documento.** Toda versión de aquí se lee de un `package.json` real, no se
> copia de la versión anterior del documento. El comando de verificación está al final, en
> «Cómo se mantiene esto cierto». Si este documento y un `package.json` discrepan, **gana el
> `package.json`** y este documento es un defecto que hay que corregir.

---

## Por capa

| Capa | Tecnología | Versión | Propósito |
|---|---|---|---|
| **Blockchain** | Ronin (EVM, OP Stack L2, chain ID 2020) | — | Red principal |
| **Compilador** | Solidity | **0.8.38** | EVM target `prague` explícito. Bump desde 0.8.28 por **SOL-2026-7** — ver ADR-0028 |
| **Smart contracts** | Hardhat | **^3.17.0** | Compilación, tests (`node:test` nativo) |
| **Upgradeable** | OpenZeppelin UUPS | **^5.7.0** | Contratos actualizables |
| **Deploy** | `hardhat-deploy` v2 (que **es** rocketh) | **^2.0.26** | Ver «La confusión hardhat-deploy / rocketh» |
| **VRF** | Ronin VRF nativo | — | Aleatoriedad verificable, on-chain |
| **USDC** | CCIP Bridged (`0x0b70…8adc`) | — | Moneda de juego |
| **Frontend** | Next.js (App Router) | **16.4.3** | Aplicación web. Ver «Deuda de seguridad activa» |
| **UI** | Tailwind CSS | **4.2.4** (pinned) | Estilos |
| **UI primitives** | `radix-ui` + shadcn/ui | **^1.8.1** | Componentes headless |
| **Iconos** | `@phosphor-icons/react` | **^2.1.0** | Prohibido Lucide y FontAwesome — lo bloquea el lint |
| **Animaciones (juego)** | `motion` + `tw-animate-css` | **^14.8.0** / **^1.2.0** | Juegos y transiciones CSS |
| **Animaciones (landing)** | GSAP + `@gsap/react` | **^3.15.0** / **^2.1.2** | Scroll de landing page |
| **Wallet** | `@sky-mavis/tanto-widget` | **^0.0.5** | Ronin Wallet (EIP-6963) + WalletConnect. **Sin keyless** — ADR-0027 |
| **Web3** | Wagmi v2 + viem | **^2** / **^2.56.7** | Interacción blockchain |
| **Backend** | Node.js worker | — | Matchmaking, WS, operador |
| **WebSockets** | `ws` | **^8.21.3** | Comunicación tiempo real |
| **Auth** | SIWE (EIP-4361) + `jose` | viem/siwe + **^6.2.12** | Firma server-side (EOA + EIP-1271) y JWT de sesión |
| **Estado** | `xstate` | **^5.33.3** | Máquinas de estado — **en el worker, no en `shared`** |
| **Logging** | `pino` + `pino-opentelemetry-transport` | **^10.4.0** / **^4.0.2** | Wide events JSON, OTLP |
| **Resiliencia** | `effect` | **4.0.0-rc.115** (pin exacto) | Circuit breaker, retry, timeout — ADR-0009 |
| **Hosting frontend** | Vercel | — | Deploy y CDN. **Plan Pro obligatorio** (Hobby prohíbe uso comercial) |
| **Hosting backend** | Railway | — | Worker persistente. Plan Hobby |
| **Testnet** | Ronin Saigon (202601) | — | Desarrollo y QA |
| **Verificación** | Sourcify (Ronin) | — | Verificación de contratos |
| **Monorepo** | Turborepo + pnpm | **^2.11.10** / **pnpm 12.5.1** | Orquestación de builds |
| **Lint/format** | Biome | **^2.5.14** (2.5.14 instalado) | Raíz, `apps/worker`, `contracts/`, `packages/`. Ver «Lint: dos herramientas, a propósito» |
| **Lenguaje** | TypeScript | **7.0.2** · `apps/web` sobre la API 6 | `apps/web` lleva un alias deliberado — ver «Frontend» |

> **Deuda de seguridad cerrada.** El pin exacto `next@16.4.2` que exigía la corrección de los 2 RCE
> críticos de `16.3.8` (#1534) se sustituyó por `16.4.3`, que mantiene el parche y ya está fuera de la
> ventana de maduración. La fila de arriba no es una vulnerabilidad conocida; queda como registro de
> que el pin temporal se retiró.

---

## Lo que la versión 1.0 decía mal

Se listan porque un documento que solo crece acaba siendo ficción, y porque el patrón importa: casi
todas las discrepancias venían de **copiar la tabla en vez de leer `package.json`**.

| Decía | Real | Tipo |
|---|---|---|
| `pnpm` 12.1.0 | **12.5.1** | Versión obsoleta |
| `vitest` 4.1.11 | **^5.0.1** | Versión obsoleta |
| `hardhat` ^3.16.0 | **^3.21.2** | Versión obsoleta |
| `biome` ^2.5.13 | **^2.5.14** | Versión obsoleta |
| `turbo` ^2.10.11 | **^2.10.13** | Versión obsoleta |
| `viem` 2.56.3 «alineado en todos los workspaces» | **^2.56.7** en web/worker/shared, **2.56.7 exacto** en contracts | Versión obsoleta |
| `@tanstack/react-query` ^5.101.4 | **^5.103.1** | Versión obsoleta |
| `motion` ^13.2.0 | **^13.4.0** | Versión obsoleta |
| `next` ^16.3.5 (en dos sitios) | **^16.3.8** | Versión obsoleta |
| `@next/bundle-analyzer` ^16.3.5 | ^16.3.5 | Correcto |
| `jsdom` ^30.0.1 | **^30.1.0** | Versión obsoleta |
| `fast-check` ^4.10.0 | **^4.10.1** | Versión obsoleta |
| `xstate` en `packages/shared` | **Está en `apps/worker`** | **Workspace equivocado** |
| `ulidx` en `packages/shared` | **No existe en el repositorio** | **Paquete fantasma** |
| `shared` tiene `typescript` como dependencia de runtime | Correcto (dev) | — |

**Los dos errores que no son de versión:**

- **`ulidx` no existe.** Ni en `shared`, ni en ningún `package.json`, ni una sola importación en el
  código. Es un paquete fantasma: alguien lo planificó y nunca entró, pero el documento lo listaba
  como dependencia instalada.
- **`xstate` está en el workspace equivocado.** El documento lo atribuía a `packages/shared` con el
  argumento de «definiciones de máquinas compartidas». La realidad: `shared` **no** tiene `xstate`;
  lo tiene `apps/worker`. Y es coherente con la regla del propio documento («lógica de negocio
  prohibida en `shared`»): una máquina de estado **es** lógica de negocio.

---

## La confusión hardhat-deploy / rocketh

La versión 1.0 decía: *«se listan a la vez `hardhat-deploy` y `rocketh` cuando el pipeline real usa
`rocketh`»*. Eso está mal, y el matiz importa para no romper el deploy.

**`hardhat-deploy` v2 *es* rocketh.** No son dos frameworks compitiendo. El comentario está en el
propio código, en `contracts/hardhat.config.ts:9`:

```ts
// hardhat-deploy v2 (rocketh) resolves `destinations[].folder` against
// process.cwd(), not Hardhat's paths.root.
```

Y el plugin que se registra es `HardhatDeploy`, de `hardhat-deploy`. Los paquetes `@rocketh/*` son su
implementación interna, no una alternativa.

**Consecuencia práctica:** cuando alguien lea «usa rocketh» y borre `hardhat-deploy`, rompe el
deploy. El nombre del plugin es `hardhat-deploy`; `rocketh` es lo que hay dentro.

---

## Lint: dos herramientas, a propósito

| Ámbito | Herramienta | Comando |
|---|---|---|
| Raíz, `packages/`, `apps/worker`, `contracts/`, `specs/`, `scripts/`, `skills/` | **Biome** | `pnpm lint` → `biome check .` |
| `apps/web` | **ESLint** (`eslint-config-next`) | `pnpm --filter ./apps/web lint` → `eslint .` |

`apps/web` conserva ESLint porque `eslint-config-next` incluye las reglas de Next.js y React
(Hooks, Server Components) que Biome todavía no cubre. No es deuda técnica: es una división por
competencia.

**Estado real de ese comando hoy:** `pnpm --filter ./apps/web lint` **sale con código 1**. Reporta
**11 errores y 17 avisos**, todos preexistentes y ninguno bloqueante del build (el CI no ejecuta
este comando). Son reglas de React 19 infringidas en código anterior:

| Regla | Qué marca |
|---|---|
| `react-hooks/rules-of-hooks` | `useEffectEvent` llamado fuera de un Effect (2 casos) |
| Regla del compilador | `Cannot call impure function during render` (1) |
| Regla del compilador | `Cannot access refs during render` (4) |
| `react-hooks/exhaustive-deps` | Dependencias faltantes (17 avisos) |

Se arreglan en un PR propio, no aquí: son cambios de comportamiento en hooks, no de documentación.
Se declara para que nadie lea la tabla de arriba y crea que el frontend está limpio.

**Lo que sí es deuda:** el alcance de Biome es una **lista blanca de directorios**, no «todo menos lo
excluido». Un archivo fuera de esa lista nunca se comprueba y nada lo reporta — probado con una
sonda que quedó sin detectar. Caso real: `abi-check.ts`, en la raíz, trackeado y sin lintear. Está
documentado con su evidencia en `CONVENTIONS.md` → «Deuda de automatización».

---

## Estructura del monorepo

```
cryptoduels/
├── contracts/                    # Proyecto Hardhat
│   ├── contracts/                # CryptoDuelsVault.sol, GameResolver.sol, test/
│   ├── deploy/                   # 001_deploy_game_resolver.ts, 002_deploy_vault.ts
│   ├── rocketh/                  # config.ts, deploy.ts, deploy-guard.ts, tx-fees.ts
│   ├── foundry/                  # Tests de invariantes (forge)
│   └── hardhat.config.ts
│
├── apps/
│   ├── web/                      # Next.js frontend
│   │   ├── app/                  # App Router
│   │   ├── src/                  # Dominio-first: auth, contracts, design, duels, games,
│   │   │                         #   history, landing, lobby, matchmaking, practice,
│   │   │                         #   security, shared, wallet, ws
│   │   ├── e2e/                  # Playwright
│   │   └── next.config.mjs
│   │
│   └── worker/                   # Backend (WS + HTTP en el mismo puerto)
│       └── src/                  # bootstrap, config, logger + dominios: auth, chess,
│                                 #   concurrency, duels, errors, events, games, health,
│                                 #   infra, matchmaking, operator, redis, vrf, ws
│
├── packages/
│   └── shared/                   # @cryptoduels/shared — tipos, constantes, schemas
│                                 #   (entry: src/index.ts, sin barrel exports)
│
├── .pi/                          # Skills y comandos de prompt
├── docs/                         # Documentación
├── odd/                          # Feature tasks (ODD)
├── openspec/                     # Change specs (SDD)
├── specs/                        # BDD (Gherkin + step definitions)
└── turbo.json
```

---

## Dependencias por workspace

### Raíz

| Paquete | Versión | Propósito |
|---|---|---|
| `turbo` | ^2.11.10 | Orquestación de builds |
| `@biomejs/biome` | ^2.5.14 | Linter + formatter |
| `@commitlint/cli` + `config-conventional` | ^21.2.2 | Gate de Conventional Commits |
| `simple-git-hooks` | ^2.14.0 | Hooks locales (pre-commit, pre-push, commit-msg, post-merge) |
| `@cucumber/cucumber` | ^13.3.0 | Runner BDD (`pnpm test:bdd`) |
| `jscpd` | 5.4.2 | Gate DRY (`pnpm test:dry`) + dead-code + clones semánticos |
| `vite` | ^8.3.5 | Base de los runners de test |
| `tsx` | ^4.23.15 | Ejecución TypeScript en scripts |
| `railway` | ^3.16.0 | CLI de deploy del worker |
| `yaml` | ^2.9.1 | Lectura de configuración (skills) |
| `nanoid` | ^6.0.2 | IDs |
| `knip` | 6.44.1 | dead-code, clones semánticos (`pnpm check:dead-code`) |
| `typescript` | 7.0.2 | Compartido |
| `pnpm` (packageManager) | **12.5.1** | Gestor de paquetes |

### Contratos

| Paquete | Versión | Propósito |
|---|---|---|
| `@openzeppelin/contracts` | ^5.7.0 | UUPS, ReentrancyGuard, SafeERC20, AccessControl, Pausable |
| `@openzeppelin/contracts-upgradeable` | ^5.7.0 | Variantes upgradeable |
| `hardhat` | ^3.21.2 | Compilación, tests (`node:test`), deploy |
| `@nomicfoundation/hardhat-node-test-runner` | ^3.1.2 | Runner `node:test` |
| `@nomicfoundation/hardhat-viem` | ^3.1.0 | Clientes viem tipados |
| `hardhat-deploy` | ^2.3.0 | Framework de deploy (**es** rocketh v2) |
| `rocketh` | ^0.26.2 | Motor interno de hardhat-deploy v2 |
| `@rocketh/deploy` | ^0.22.5 | Utilidades de deploy |
| `@rocketh/node` | ^0.22.4 | Nodo local para tests |
| `@rocketh/proxy` | ^0.21.6 | Soporte UUPS |
| `@rocketh/read-execute` | 0.23.1 | Carga y ejecución on-chain programática |
| `@rocketh/signer` | ^0.20.4 | Firmado de transacciones |
| `@rocketh/viem` | ^0.20.5 | Integración viem |
| `forge-std` | git pin `bf647bd6` | Librería de tests Foundry (pin por commit, no por versión) |
| `viem` | **2.56.7** (exacto) | Interacción blockchain |
| `fast-check` | ^4.10.1 | Property-based testing |
| `dotenv` | ^18.0.0 | Variables de entorno |
| `ws` | 8.22.1 | WebSocket para tests de contratos |
| `typescript` | 7.0.2 | Tipado |

> **Nota VRF**: `@roninchain/vrf` **no** está instalado como paquete. La integración es on-chain
> contra el coordinator de Ronin (`VRFConsumer` en `CryptoDuelsVault.sol`).

### Frontend (`apps/web/`)

| Paquete | Versión | Propósito |
|---|---|---|
| **Framework** | | |
| `next` | **16.4.3** | Framework web. Ver «Deuda de seguridad activa» |
| `react` / `react-dom` | ^19.3.0 | UI |
| **Estilos y UI** | | |
| `tailwindcss` | 4.2.4 (pinned) | Estilos |
| `@tailwindcss/postcss` | ^4.3.3 | Integración PostCSS |
| `tw-animate-css` | ^1.2.0 | Transiciones CSS |
| `radix-ui` | ^1.8.1 | Primitivos headless (base de shadcn/ui) |
| `class-variance-authority` | ^0.7.1 | Estilos por variantes |
| `clsx` | ^2.1.0 | Class names condicionales |
| `tailwind-merge` | ^3.7.0 | Deduplicación de clases |
| `cmdk` | ^1.1.1 | Command palette |
| `@phosphor-icons/react` | ^2.1.0 | Iconos. **Prohibido Lucide/FontAwesome** (lint) |
| **Animaciones** | | |
| `motion` | ^14.8.0 | Animaciones de juego y transiciones |
| `gsap` | ^3.15.0 | Landing page, scroll |
| `@gsap/react` | ^2.1.2 | Integración GSAP + React |
| **Datos y estado** | | |
| `@tanstack/react-query` | ^5.103.1 | Cache de queries |
| `@tanstack/react-query-devtools` | ^5.103.1 | DevTools |
| `@tanstack/react-table` | ^9.3.1 | Tablas |
| `@tanstack/react-virtual` | ^3.14.12 | Listas virtualizadas |
| **Web3** | | |
| `wagmi` | ^2 | Hooks Web3 |
| `viem` | ^2.56.7 | Interacción blockchain |
| `@sky-mavis/tanto-widget` | ^0.0.5 | Wallet Ronin. Keyless retirado — ADR-0027 |
| **Feedback** | | |
| `sileo` | ^0.1.6 | Toasts. **Prohibido sonner** (lint) |
| **Juegos** | | |
| `chess.js` | ^1.4.0 | Motor de ajedrez (validación, estado) |
| `react-chessboard` | ^5.12.1 | Tablero visual |
| **Observabilidad** | | |
| `@vercel/analytics` | ^2.0.1 | Web analytics |
| `@vercel/speed-insights` | ^2.0.0 | Performance |
| **PWA** | | |
| `serwist` + `@serwist/next` | ^9.5.12 | Service Worker |
| **Tooling** | | |
| `babel-plugin-react-compiler` | ^1.0.0 | React Compiler (auto-memo) |
| `@next/bundle-analyzer` | ^16.4.3 | Análisis de bundle |
| `agentation` | ^3.1.2 | Toolbar de anotaciones visuales |
| `eslint` + `eslint-config-next` | ^9.39.5 / ^16.3.5 | Lint propio del frontend |
| `typescript` | **`npm:@typescript/typescript6@6.0.2`** | **Alias deliberado.** Ver nota debajo |
| `undici` | ^7.30.1 | Cliente HTTP |
| **Testing** | | |
| `vitest` | **^5.0.5** | Test runner |
| `@vitest/coverage-v8` | ^5.0.5 | Cobertura |
| `@testing-library/react` | ^16.3.3 | Testing de componentes |
| `@testing-library/jest-dom` | ^7.0.1 | Matchers de DOM |
| `@testing-library/user-event` | ^14.6.8 | Interacciones |
| `jsdom` | ^30.1.3 | DOM virtual |
| `@vitejs/plugin-react` | ^6.1.2 | Plugin Vite para React |
| `@playwright/test` + `@axe-core/playwright` | ^1.63.0 / ^4.13.0 | E2E + accesibilidad |
| `@stryker-mutator/core` + `vitest-runner` | ^10.0.0 | Mutation testing |
| `fast-check` | ^4.10.2 | Property-based testing |

> **No planificado**: error tracking externo (Sentry y similares), descartado por decisión del
> director (2026-09-20). La observabilidad de errores se cubre con logs estructurados (wide events)
> y alertas sobre métricas.

> **Por qué `apps/web` lleva un alias de TypeScript.** TypeScript 7 es un port nativo a Go y **no
> incluye la API del compilador**. `typescript-eslint`, que `eslint-config-next` arrastra, importa esa
> API y sin ella aborta antes de lintar un solo fichero (`typescript-eslint does not support TS 7.0`).
> Microsoft publicó `@typescript/typescript6` justo para esta transición: reexporta la API de 6.0 y
> expone su binario como `tsc6`, así que `tsc` sigue resolviendo a 7.0.2 y se conserva la velocidad.
> **Es intencionado: no lo cambies a `7.0.2`** — eslint dejaría de arrancar.
>
> **Condición de salida, comprobada 2026-11-06.** No basta con que exista la API de 7.1: ya existe en
> `7.1.0-beta`, pero en subpaths nuevos (`typescript/sync`, `typescript/ast/is`), `require('typescript')`
> sigue devolviendo solo el shim de versión, y `typescript-eslint` **rechaza TS 7 en todas sus
> versiones publicadas** (8.72.1 y el canary declaran `>=4.8.4 <6.1.0`). La condición real es el
> issue #10940; hasta que se cierre, el alias se queda.

### Backend worker (`apps/worker/`)

| Paquete | Versión | Propósito |
|---|---|---|
| `ws` | 8.22.1 | WebSocket server |
| `ioredis` | ^6.0.0 | Redis (colas, sesiones, rate limiting) |
| `viem` | ^2.56.7 | Contratos + SIWE (`viem/siwe`) |
| `jose` | 6.2.15 | JWT de sesión. **Waypoint retirado** — `auth/waypoint.ts` valida contra un backend apagado y debe retirarse (ADR-0027) |
| `zod` | ^4.6.7 | Validación en fronteras |
| `p-limit` | ^7.3.3 | Concurrencia acotada |
| `pino` | ^10.4.0 | Logger JSON estructurado (redacción de dos capas) |
| `pino-opentelemetry-transport` | ^4.0.2 | Export OTLP |
| `pino-pretty` | 13.2.0 | Salida legible en desarrollo |
| `effect` | **4.0.0-rc.115** (pin exacto) | Resiliencia RPC/operator — ADR-0009 |
| `xstate` | ^5.33.3 | Máquinas de estado del dominio |
| `chess.js` | ^1.4.0 | Motor de ajedrez server-side |
| `dotenv` | ^18.0.9 | Variables de entorno |
| `tsx` | ^4.23.15 | Ejecución TypeScript en desarrollo |
| `tsup` | ^9.0.0 | Bundling de producción |
| `vitest` | **^5.0.5** | Testing (`--pool=forks`) |
| `@vitest/coverage-v8` | ^5.0.5 | Cobertura |
| `@stryker-mutator/core` + `vitest-runner` | ^10.0.0 | Mutation testing |
| `fast-check` | ^4.10.2 | Property-based testing |
| `@types/ws` | ^8.18.2 | Tipos de `ws` |
| `@types/node` | ^22.20.5 | Tipos de Node |

### Shared (`packages/shared/`)

| Paquete | Versión | Propósito |
|---|---|---|
| `zod` | ^4.6.7 | Schemas transversales |
| `viem` | ^2.56.7 | Tipos de cadena/dirección |
| `nanoid` | 6.0.2 | IDs en schemas |
| `vitest` | ^5.0.5 | Testing |
| `fast-check` | ^4.10.2 | Property-based testing |
| `@vitest/coverage-v8` | ^5.0.5 | Cobertura |
| `typescript` | 7.0.2 | Tipos compartidos |

> **Solo tipos, constantes y validación transversal.** Las dependencias de runtime existen
> exclusivamente para soportar esas funciones. **Lógica de negocio: prohibida aquí.** Por eso
> `xstate` está en el worker y no en `shared`: una máquina de estado es lógica de negocio.
>
> Este paquete **no usa barrel exports**. Se importa del archivo fuente directamente; lo hace
> cumplir `noBarrelFile` en `biome.json`.

---

## Tipografía

| Uso | Fuente |
|---|---|
| Títulos y display | **Outfit** |
| Cuerpo | **Geist Sans** |
| Monospace (datos, stats, direcciones) | **Geist Mono** |

Prohibido Inter, Roboto y Arial: son el aspecto por defecto que hace que todo se vea igual.

---

## Next.js 16 — lo que el proyecto usa de verdad

La versión 1.0 listaba nueve features, varias de ellas sin usar. Esta tabla distingue lo que el
código **usa** de lo que está **disponible**.

| Feature | Estado | Evidencia |
|---|---|---|
| `transitionTypes` en `<Link>` (View Transitions) | **En uso** | `landing/HeroSection.tsx:70`, `shared/ui/FloatingNav.tsx:128` |
| `unstable_retry()` en `error.tsx` | **No usado** | Cero ocurrencias en el código |
| `unstable_catchError()` | **No usado** | Cero ocurrencias |
| `output: 'standalone'` | **No configurado** | `next.config.mjs` no declara `output`. Se despliega en Vercel, que no lo necesita; sería requisito solo para Docker/Coolify |
| SRI para CSP | **No usado** | — |
| `logging.browserToTerminal` | **No usado** | — |
| Lock file `.next/dev/lock` | Comportamiento del framework | — |

**Por qué se separa:** un documento que presenta como «usado» lo que solo está «disponible» engaña
al que lee. Si alguien pregunta «¿cómo depuro un error de RSC aquí?» y el documento dice que hay
`unstable_retry()`, pierde el tiempo buscando algo que no existe en el código.

---

## Cómo se mantiene esto cierto

**No se copia la tabla. Se lee de los `package.json`.** El comando:

```bash
node -e '
const fs=require("fs");
for(const f of ["package.json","apps/web/package.json","apps/worker/package.json",
               "packages/shared/package.json","contracts/package.json"]){
  const j=JSON.parse(fs.readFileSync(f,"utf8"));
  const all={...j.dependencies,...j.devDependencies};
  console.log("\n=== "+f+" ===");
  Object.keys(all).sort().forEach(k=>console.log(k+"@"+all[k]));
}'
```

**Cuándo se actualiza:** al mergear un PR que cambie un `package.json`. No en una tarea aparte
«de reconciliación»: eso es lo que produjo la versión 1.0, que llegó a declarar un paquete fantasma
(`ulidx`) y a atribuir `xstate` al workspace equivocado.

**Regla anti-podredumbre:** si una fila de este documento no se puede verificar con el comando de
arriba, la fila se borra.

---

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-10-05 | Tabla de stack con nota admitiendo sus propias discrepancias. |
| 2.0 | 2026-10-26 | **Reconciliado contra los cinco `package.json`.** **11 versiones** corregidas (pnpm, vitest, hardhat, biome, turbo, viem, react-query, motion, next, jsdom, fast-check) y **2 errores estructurales**: eliminado `ulidx`, que no existe en el repositorio; `xstate` movido de `shared` a `apps/worker`, donde realmente está, con el motivo. Aclarada la falsa contradicción `hardhat-deploy`/`rocketh`: `hardhat-deploy` v2 **es** rocketh. Añadida la sección de lint con dos herramientas (Biome en la raíz, ESLint en `apps/web`) y la deuda del alcance en lista blanca. Separadas las features de Next.js que el código **usa** de las que solo están **disponibles**, con evidencia. Añadida la deuda de seguridad activa de `next@^16.3.8` (2 RCE, PR #1534). Añadido el comando de verificación. |
| 2.1 | 2026-11-01 | **39 filas de versión releídas de los `package.json`** tras el lote de dependencias. Cambios que no son números: `next` pasa de `^16.3.8` al pin `16.4.3`, que mantiene el parche de los 2 RCE y cierra la deuda de seguridad; `motion` sube a `^14.8.0` (sin cambios de API rotos, según su guía oficial); `vitest` 5.0.5 y `turbo` 2.11.10 alinean todos los workspaces. Corrección de paso: dos filas decían `zod ^4.6` cuando el manifiesto ya declaraba `^4.6.7`. **No** se movieron `viem`, `effect`, `hardhat`, `rocketh`, `jose`, `ws` ni `@biomejs/biome`: sus releases resolubles no habían pasado la ventana de 7 días del gate de suministro. |
| 2.2 | 2026-11-09 | **Maturity subset bumps (7+ days):** `hardhat` ^3.21.2, `hardhat-deploy` ^2.3.0, `rocketh` ^0.26.2 (y todos los `@rocketh/*`), `@nomicfoundation/hardhat-node-test-runner` ^3.1.2, `@nomicfoundation/hardhat-viem` ^3.1.0, `knip` 6.44.1, `jose` 6.2.15, `ws` 8.22.1. `jose` y `ws` van con pin exacto porque un caret resuelve a la última release del rango, que era de horas antes y no pasa la ventana. Override floors: `ws` ^8.22.1, `nanoid` ^6.0.2. Override `lodash.omit >=4.18.0` para cerrar la polución de prototipo en la cadena de producción. `decompress` tolerance re-date 2026-09-30 → 2026-11-09 con decisión documentada. **No** entran `next`, `biome`, `viem`, `vitest`, `vite`, `motion`, `gsap`, `undici`, `glob`, `@tanstack/*`, `@playwright/test` ni `effect`: releases de 3-6 días, fuera de la ventana. |
