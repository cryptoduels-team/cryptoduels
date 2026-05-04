# CLAUDE.md

## Identidad

**CryptoDuels** — duelos 1v1 P2P en Ronin con USDC. **Facilitador, NO casino**.
Terminologia de casino o apuestas PROHIBIDAS. Siempre usar vocabulario sobre duelos deterministas y similares.
Estado: pre-implementacion, equipo 1 dev + IA. Detalle en `docs/` (SPEC, ARCHITECTURE, RONIN, SECURITY, ECONOMY, GAMES, STACK).

## REGLA OBLIGATORIA

- SIEMPRE ejecutar el filtro senior en cada acción, y pensar: ¿Un ingeniero de Apple, Microsoft o Google validaría lo que estoy haciendo?

## Convenciones generales

- Maximo **400 lineas por archivo**. Codigo en **ingles**, UI en **espanol de España (RAE)**.
- Sin title case en espaol: solo mayuscula en la primera palabra. "Cara o cruz", no "Cara o Cruz".
- **pnpm obligatorio** (`packageManager: pnpm@9.15.0`). NEVER `npm`/`yarn`.
- **Screaming architecture**: estructura por dominio de negocio, NUNCA carpetas genericas (`components/`, `services/`, `utils/`) en raiz.
- Importacion explicita desde archivo fuente. **NEVER barrel imports**.
- TDD OBLIGATORIO Y BASE DE CUALQUIER ACCIÓN: bug fix = test que falle PRIMERO, luego corregir.
- No adivinar rendimiento — medir primero, optimizar despues.

## Frontend (`apps/web/`)

- Server Components por defecto, `'use client'` solo cuando necesario.
- **React Compiler activo** — NO usar `useMemo`/`useCallback` manualmente. Respetar Rules of React (no mutacion en render).
- `BigInt` -> `string` en JSON serialization.
- USDC: **exact approval** (no unlimited), verificar resultado vs evento on-chain.
- `min-h-[100dvh]` (NO `h-screen` — fix iOS Safari).
- **Cero hex literals**. Todo color via token (`bg-background-subtle`, no `bg-[#131316]`). Si falta token, crearlo en `globals.css` PRIMERO.
- **shadcn/ui customizado** — nunca default generico. Diseno siguiendo skills `taste-skill` + `apple-experience` + `soft-skill`.
- Iconos: `@phosphor-icons/react` (Light). NO Lucide ni FontAwesome.
- **Tailwind v4 pinned exacto** (`4.2.4`, sin caret). NO actualizar sin validar `@theme` inline + tokens.
- Redirect URLs validadas contra allow-list. NEVER redirect externo sin validar.
- Accesibilidad obligatoria (WCAG 2.2): semantica, ARIA, focus management.

## Backend (`apps/worker/`)

- WS + HTTP en **mismo `process.env.PORT`**. Heartbeat ping/pong cada 30s.
- Graceful shutdown: `drainingSeconds = 30`.
- Mutex por jugador para operaciones criticas. Nonce queue para operator. Reconstruir estado de duelos al arrancar.
- Upload validation por **content signature (magic bytes)**, NEVER por extension.
- Log critico estructurado (JSON) para todo lo que mueva fondos: `action`, `playerId`, `amount`, `txHash`, `timestamp`.
- Tests con **Vitest 4.1+** y `--pool=forks`.

## Verificacion de runtime

- Tests != runtime. Contratos: test + deploy Saigon manual. Backend: 2 clientes WS simultaneos.
- Frontend: flujo completo `connect -> deposit -> duel -> withdraw`.
- **Invariante on-chain**: `sum(balances) + sum(escrows) == USDC.balanceOf(contract)`.

## Git

- **NUNCA** trabajar en `main`. Rama por feature/fix. Conventional Commits obligatorio.
- Scopes: `contracts`, `vault`, `resolver`, `worker`, `ws`, `frontend`, `lobby`, `games`, `wallet`, `shared`, `deploy`.
- Ramas: `feature/`, `fix/`, `refactor/`, `chore/`.
- Review antes de merge: `/enterprise-review` o `/pr-review-toolkit:review-pr`.

## Skills y docs

- Meta-skills: `/enforce-skills`, `/learn`, `/update-skills`, `/verify-skills`, `/enterprise-review`.
- Skills de dominio auto-loaded desde `AGENTS.md`. **Leer skill o doc relevante ANTES de implementar** — son la fuente de verdad.

## Entorno

Windows 11, Git Bash. Forward slashes en paths. Hooks en `.mjs` con `node script.mjs`. Preferir Edit/Write sobre Bash. **CLI sobre MCP** cuando ambos resuelven la tarea.

## Comportamiento

- Sesgo hacia accion — no pedir permiso para tareas obvias dentro del scope solicitado.
- Exhaustivo en primer intento — nada de codigo parcial que requiera "ahora agrega X".
- Verificar antes de afirmar — Grep/Read para confirmar patrones antes de decir "el proyecto usa X".
- Cerrar sesion con Engram — SIEMPRE ejecutar protocolo de cierre al finalizar.

## Idioma de respuesta

Toda comunicacion en **español de España (norma RAE)**. Tú/vale/comprueba/vosotros. NO voseo. Codigo e identificadores en inglés.
**Explicar todo en palabras simples**. Antes de usar jerga técnica, dar contexto en una línea o analogía. La claridad gana sobre la concisión cuando el receptor puede no dominar el término.
