# Conflict Precedents

Resoluciones predefinidas para cuando dos skills dan guidance contradictoria.
Antes de decidir por tu cuenta, consulta este documento.

## Como usar

1. Identificar las skills en conflicto
2. Buscar el precedente que aplica
3. Aplicar la resolucion
4. Si no existe precedente, documentar el nuevo conflicto y su resolucion aqui

---

## 1. Seguridad vs detalle de errores

**Conflicto**: `defi-security` / `blockchain-game-security` dicen "nunca exponer errores internos al usuario" vs `error-handling-patterns` dice "usar mensajes descriptivos para debugging".
**Resolucion**: Seguridad gana en errores user-facing. Internamente, log estructurado JSON con detalle completo (`action`, `playerId`, `txHash`, `stack`). El usuario ve mensaje generico + codigo de error (ej. `E_DUEL_003`). En contratos Solidity, custom errors con parametros para debugging on-chain (`DuelNotActive(duelId)`) pero sin exponer estado interno sensible.
**Aplica a**: Error boundaries del frontend, respuestas WS, custom errors en Solidity, API responses.

---

## 2. Seguridad vs conveniencia UX (aprobacion USDC)

**Conflicto**: `frontend-web3` / `usdc-erc20-approval-flows` podrian simplificar el flujo con `approve(MAX_UINT256)` (un solo tx) vs `defi-security` / `blockchain-game-security` exigen aprobacion exacta + revocacion post-deposito.
**Resolucion**: Seguridad gana sin excepciones. Siempre aprobacion exacta (`parseUnits(amount, 6)`), nunca unlimited. UI debe mostrar el monto exacto que se aprueba — "Aprobar infinito" esta prohibido. El flujo 2-step (approve + deposit) es obligatorio. Revocar allowance tras deposito exitoso. La UX compensa con feedback claro en cada paso (estado: idle -> approving -> approved -> depositing -> done).
**Aplica a**: Deposit flow, approve USDC, cualquier interaccion con allowance ERC-20.

---

## 3. Rendimiento (cache) vs correccion on-chain

**Conflicto**: `caching-strategies` recomienda cachear balances de jugadores y config de tiers en Redis vs `defi-security` / `game-result-verification` exigen verificar contra la chain como fuente de verdad.
**Resolucion**: Cache para lectura optimista, chain para operaciones con fondos. Balances en UI: cache con TTL corto (30s) + invalidacion por evento on-chain. Antes de `createDuel` o `withdraw`: SIEMPRE verificar on-chain (`publicClient.readContract`). Resultados de duelos: mostrar WS optimista, pero marcar como "verificando" hasta confirmar evento `DuelResolved` on-chain. La chain es canonica, el cache es cosmetic.
**Aplica a**: Balance display, tier config, resultado de duelos, withdraw validation.

---

## 4. DRY (tipos compartidos) vs localidad de dominio

**Conflicto**: `clean-code` dice "extraer duplicados, reusar" (DRY) vs `clean-architecture` / screaming architecture dice que cada dominio debe ser autocontenido y no depender de otros dominios.
**Resolucion**: Compartir en `packages/shared/` SOLO tipos transversales (message schemas, tier config, game types, USDC constants). Logica de negocio NUNCA se comparte — cada dominio tiene su propia implementacion. Si un tipo solo lo usan 2 dominios, evaluar si realmente es transversal o si es coincidencia. Duplicar es aceptable cuando la alternativa es acoplamiento entre dominios.
**Aplica a**: `packages/shared/` scope, WebSocket message types, tier definitions, game registry types.

---

## 5. TypeScript strict vs pragmatismo (`as` casts)

**Conflicto**: `typescript-expert` / AGENTS.md exigen `strict: true` sin `as` casting vs la realidad de integraciones Web3 donde viem/wagmi devuelven tipos que requieren narrowing complejo.
**Resolucion**: `strict: true` es innegociable. `as` permitido SOLO con justificacion en comentario inline y SOLO en estos casos: (1) respuestas de viem donde el tipo devuelto es `unknown` y existe validacion previa, (2) discriminated unions donde TypeScript no puede inferir el narrowing tras un guard. Cada `as` debe tener un `// @ts-cast: <razon>` que explique por que es seguro. Si el cast es para "ir rapido", refactorizar con type guard.
**Aplica a**: Integraciones viem/wagmi, deserializacion de mensajes WS, respuestas de contratos.

---

## 6. Mock mode vs seguridad en produccion

**Conflicto**: `testing-patterns` necesita mock data para tests rapidos vs `blockchain-game-security` exige que mock data NUNCA llegue a produccion (balances falsos, resultados inventados).
**Resolucion**: Todo archivo que exporte `MOCK_*` data DEBE llamar `assertMockMode()` en el scope del modulo (top-level). El guard va en el archivo fuente del mock, NO en cada componente que lo importa. Si el mock module tiene el guard, los consumidores son seguros. `assertMockMode()` lanza en `NODE_ENV === 'production'`. Tests usan `NODE_ENV=test`. Jamas importar mock data condicionalmente con `if (dev)` — el bundler puede no tree-shake correctamente.
**Aplica a**: Mock fixtures, test data, storybook stories, dev-only components.

---

## 7. Reglas AGENTS.md (cero hex) vs Canvas/WebGL

**Conflicto**: AGENTS.md dice "zero hex literals en className — todo via design token" vs componentes Canvas/WebGL/Three.js donde los colores se pasan como hex a APIs graficas que no aceptan tokens CSS.
**Resolucion**: La regla de cero hex aplica a Tailwind className y style props de React. Para Canvas 2D (`ctx.fillStyle`), WebGL uniforms, y Three.js materials, hex literals son aceptables SOLO dentro del archivo del componente grafico. Extraer a constantes nombradas en la parte superior del archivo (`const WINNER_GLOW = '#22c55e'`). Si el color ya existe como token CSS, leerlo con `getComputedStyle` cuando sea posible.
**Aplica a**: Componentes `CoinVisual`, `DiceVisual`, futuros juegos Canvas, efectos de particulas.

---

## 8. React Compiler vs escape hatches para game loops

**Conflicto**: AGENTS.md dice "React Compiler activo, NO usar `useMemo`/`useCallback` manualmente" vs game loops y animaciones que necesitan refs mutables y callbacks estables para `requestAnimationFrame`.
**Resolucion**: React Compiler gestiona la memoizacion general. Para game loops: usar `useRef` para estado mutable no-reactivo (posicion, velocidad, frame count) — esto NO viola Rules of React porque refs no participan en render. `useEffect` permitido SOLO para setup/cleanup de `requestAnimationFrame` loop y event listeners de Canvas. Si el Compiler rompe una animacion (render innecesario), aislar en un componente hijo `memo()` con comentario `// @perf: aislado del Compiler para game loop`. Jamas `useMemo`/`useCallback` — dejar que el Compiler decida.
**Aplica a**: Game animations, `requestAnimationFrame` loops, Canvas rendering, Framer Motion `useAnimate`.

---

## 9. Verificacion on-chain vs latencia UX

**Conflicto**: `game-result-verification` exige esperar confirmacion on-chain antes de mostrar resultado vs `frontend-web3` / `apple-experience` priorizan respuesta instantanea y sensacion fluida.
**Resolucion**: Optimistic update inmediato + verificacion asincrona. Flujo: (1) WS envia resultado -> mostrar animacion de resultado inmediatamente con indicador sutil "verificando...", (2) en paralelo, watch `DuelResolved` event on-chain, (3) al confirmar, remover indicador y marcar como verificado, (4) si hay discrepancia chain vs WS: la chain gana, revertir UI con mensaje explicativo. El usuario ve el resultado en <1s pero la verificacion corre en background. NUNCA mostrar fondos acreditados hasta confirmacion on-chain.
**Aplica a**: Pantalla de resultado de duelo, actualizacion de balance post-duelo, historial de duelos.

---

## 10. Accesibilidad vs UX de juego (Canvas/animaciones)

**Conflicto**: `web-design-guidelines` exige HTML semantico, ARIA roles, y navegacion por teclado vs juegos con animaciones Canvas/WebGL donde el foco y la semantica no aplican directamente.
**Resolucion**: Accesibilidad obligatoria en TODO menos el viewport del juego activo. El contenedor del juego debe tener `role="application"` + `aria-label` descriptivo. Resultados del juego DEBEN tener `aria-live="assertive"` para screen readers. Navegacion por teclado: lobby, seleccion de tier, deposito, historial — todo accesible. Durante la animacion del juego (2-5 segundos), no se requiere keyboard nav dentro del Canvas. Al terminar la animacion, el foco debe volver a un elemento interactivo (boton "Jugar de nuevo" o "Volver al lobby").
**Aplica a**: Componentes de juego (`CoinFlip`, `Dice`, `HigherLower`), pantalla de resultado, lobby, flujo de deposito/retiro.

---

## 11. Calidad enterprise vs velocidad de entrega

**Conflicto**: `enterprise-review` / `verification-before-completion` exigen 3 rondas de review, tests completos, zero warnings vs la realidad de equipo de 1 dev + AI donde la velocidad importa para validar product-market fit.
**Resolucion**: Calidad diferenciada por riesgo. **Tier 1 (fondos)**: enterprise completo — tests, fuzz, invariants, review 3 rondas. Contratos, deposit/withdraw, fee calculation, VRF callback. **Tier 2 (gameplay)**: tests unitarios + 1 ronda review. Matchmaking, WS protocol, game logic. **Tier 3 (UI/UX)**: visual QA + smoke test. Landing page, lobby, animaciones, copy. Nunca bajar calidad en Tier 1 por velocidad. En Tier 3, "done > perfect" es aceptable si no toca fondos.
**Aplica a**: Priorizacion de review, scope de tests, definicion de "done" por feature.

---

## 12. Estilo TypeScript vs compilador AssemblyScript

**Conflicto**: `clean-code` / `vercel-react-best-practices` piden `import type` para importaciones solo de tipo, y `biome` las aplica como autofix (`lint/style/useImportType`) — pero `asc`, el compilador de AssemblyScript que usa el subgraph, **no parsea esa sintaxis**. Falla con `ERROR TS1005: '}' expected.` aunque `tsc` y el editor lo consideren correcto.

**Resolucion**: **El compilador del ámbito gana al estilo del lenguaje vecino.** AssemblyScript no es TypeScript: es un subconjunto que se compila a wasm. Consecuencias ejecutables: (1) `biome.json` desactiva `style.useImportType` para `subgraph/**/*.ts`, con el motivo escrito en el reglamento, no solo en el config; (2) `scripts/check-assemblyscript-syntax.mjs` rechaza `import type` / `{ type X }` en los ficheros que compila `asc`, y corre en `pnpm test:hooks`; (3) `pre-push` compila el subgraph cuando tocan `subgraph/**/*.ts`; (4) al discutir un REJECT del revisor del pre-commit sobre tipos AS, se usa el oráculo del ámbito (`graph build`), no la opinión: ocurrió un rechazo que exigía `.toI32().toString()` sobre un campo `Int!` cuyo fix **rompía** la compilación.

**Aplica a**: `subgraph/src/**`, `subgraph/tests/**`, cualquier autofix de formateo o lint que toque código compilado por `asc`, y los falsos positivos de `GGA` en ese ámbito.

---
## Historial de cambios

| Fecha | Cambio |
|-------|--------|
| 2026-03-28 | Documento inicial con 11 precedentes |
| 2026-10-27 | Añadido el precedente 12 (AssemblyScript gana a TypeScript), después de que un autofix de biome rompiera `graph build` en main (PR #1551 → #1553) |
