# Ejemplo de output esperado del pipeline

Referencia para `enforce-skills/SKILL.md`. Muestra como deberia verse la consola al ejecutar el pipeline para una tarea concreta (deposit flow USDC, MODERADO).

```
━━━ Paso 0/14: Verificar rama git ━━━
[GIT] Rama actual: feature/deposit-flow ✓ (no es main)

━━━ Paso 1/14: Parsear tarea ━━━
Descripcion: Implementar deposit flow USDC en frontend
Archivos inferidos: apps/web/src/wallet/**, apps/web/src/shared/**
Conceptos: USDC, deposit, approve, Wagmi, wallet
Change-name: deposit-flow

━━━ Paso 2/14: Inventario de skills ━━━
Leyendo AGENTS.md para match de triggers + archivos...

[MATCH] frontend-web3         — trigger: "USDC deposit/withdraw"
[MATCH] usdc-erc20-approval   — trigger: "approve USDC, deposit flow"
[MATCH] shadcn-ui             — archivo: apps/web/src/components/**
[MATCH] tailwind-v4-shadcn    — archivo: apps/web/**
[MATCH] next-best-practices   — trigger: "Next.js App Router"

Skills detectadas: 8 | Descartadas: 84 (no matchean — usar --verbose-skills para detalle)

━━━ Paso 3/14: Clasificar y leer Core ━━━
Core (lectura completa ahora):
[READ] frontend-web3          — tier Core: toca libreria con version pinned (Wagmi v2) + archivo principal
[READ] usdc-erc20-approval    — tier Core: libreria pinned (viem/Wagmi) + trigger directo

Soporte (deep-read pendiente):
  shadcn-ui, tailwind-v4-shadcn, next-best-practices, clean-code, ponytail

━━━ Paso 4/14: Buscar contexto Engram ━━━
[ENGRAM] mem_context → 3 observaciones recientes
[ENGRAM] mem_search("sdd/deposit-flow") → no encontrado
[ENGRAM] mem_search("deposit USDC") → 1 resultado (id: 847)
[ENGRAM] mem_get_observation(847) → decision previa sobre approval flow

━━━ Paso 5/14: Compilar y presentar Brief ━━━
## Skills Brief — deposit-flow

### Skills detectadas (8 total)
Core (leidas): frontend-web3, usdc-erc20-approval
Soporte: shadcn-ui, tailwind-v4-shadcn, next-best-practices, clean-code, ponytail, vercel-composition-patterns

### Reglas obligatorias
1. [usdc-erc20-approval] Exact approval — NEVER unlimited
2. [frontend-web3] 2-step approve+deposit flow, parseEventLogs verification

### Anti-patrones
1. [usdc-erc20-approval] NO "Aprobar ∞" — must show exact USDC amount

### Contexto Engram
- [deposit/approval-flow] — decision previa: 2-step approve+deposit

### SDD Status
- Artifacts existentes: ninguno — se crearan en Paso 8

[SENIOR] Filtro de PLAN: ✓ (¿Apple/MS/Google validaria?)

━━━ Paso 6/14: Confirmar ━━━
Complejidad: MODERADO — 3 archivos, feature localizada. TDD + SDD + aplicar.
Brief compilado con 8 skills. Proceder con TDD + SDD pipeline?

━━━ Paso 7/14: TDD RED ━━━
[TDD] Escenarios identificados (6):
  1. Happy path: approve exacto → deposit → evento Deposited
  2. Insufficient allowance: approve menor al deposit → rechazo
  3. Zero allowance: approve(0) despues de deposit → revocacion
  4. Network error durante approve: retry → idempotente
  5. Deposit sin approval previo: revert ERC20InsufficientAllowance
  6. BigInt precision: parseUnits("10", 6) → 10000000n

[TDD] Escribiendo tests...
[TDD] Test file: apps/web/src/wallet/deposit-flow.test.ts
[TDD] Tests escritos: 6

[TDD] Resultados RED: 0 pasan, 6 FALLAN
[TDD] Fase RED completada — 6 tests definen el comportamiento deseado

━━━ Paso 8/14: SDD Pipeline ━━━
[SDD] Verificando artifacts existentes...
[SDD] sdd/deposit-flow/explore   → no existe
[SDD] sdd/deposit-flow/proposal  → no existe

[SDD] Delegando a sdd-explore...
      ... (resumen del resultado devuelto)

[SDD] Delegando a sdd-propose...
      Propuesta: Deposit flow USDC con exact approval
      ... (resumen de propuesta)

[SDD] Delegando a sdd-spec...
[SDD] Delegando a sdd-design...
[SDD] Delegando a sdd-tasks...
      Tasks generadas: 5

━━━ Paso 9/14: Aplicar (GREEN) ━━━
[DEEP] Leyendo skill shadcn-ui para archivo wallet/DepositForm.tsx...
[ENGRAM] mem_search("bugfix/wallet") → 1 resultado (id: 412)
[ENGRAM] mem_get_observation(412) — gotcha: BigInt serialization en JSON

[SDD] Task 1/5 completada: crear DepositForm component
[SDD] Task 2/5 en progreso: integrar approve flow...
[SDD] Task 3/5 completada: parseEventLogs verification
[SDD] Task 4/5 completada: error states UI
[SDD] Task 5/5 completada: BigInt serialization

[TDD] Tests despues de GREEN: 6/6 pasan ✓

━━━ Paso 10/14: REFACTOR ━━━
[TDD] REFACTOR: simplificando...
[DEEP] Extraido helper parseDepositEvent() duplicado en 2 sitios
[TDD] Tests despues de refactor: 6/6 pasan ✓

[SENIOR] Filtro de CODIGO:
  - Cumple convenciones (tamaño, naming, screaming arch): ✓
  - Sin atajos (as any, @ts-ignore): ✓
  - Manejo explicito de edge cases: ✓
  - Patrones 2026 verificados via Context7: ✓
  - Pre-existing issues resueltos: ✓

━━━ Paso 11/14: Verificar ━━━
[SDD] Ejecutando sdd-verify contra spec...
[SDD] Verificacion: 5/5 requisitos cumplidos
[TDD] Tests finales: 6/6 pasan
[SDD] Pendientes: ninguno

━━━ Paso 12/14: Narrativa final ━━━
[OUTPUT] Narrativa final

### Contexto: que pasaba

El frontend no tenia implementado el flujo de deposito USDC. Sin esto, los
jugadores no pueden financiar sus duelos — la funcionalidad principal de
CryptoDuels. Un jugador con saldo en wallet (su monedero digital) no podia
transferir USDC (la moneda estable que usa el juego) al contrato del juego
para participar en duelos.

### Como se abordo

Se leyo el codigo existente en apps/web/src/wallet/ para entender la
arquitectura actual. Se cargo la skill usdc-erc20-approval que documenta el
patron de exact approval (aprobar la cantidad exacta, nunca ilimitada) en
2 pasos: approve → deposit. Se consulto Context7 para Wagmi v2
useSimulateContract (el hook que pre-valida transacciones antes de
enviarlas) y parseEventLogs (la funcion que lee eventos del contrato para
confirmar que el deposito llego). Se buscaron patrones reales en grep.app
para confirmar la firma correcta de useSimulateContract en Wagmi v2. Se
escribieron 6 tests TDD primero (RED), luego se implemento el minimo codigo
para que pasaran (GREEN), y se simplifico sin romperlos (REFACTOR). El
filtro senior valido el resultado contra el estandar Apple/Microsoft/Google.

### Que soluciona

Antes, un jugador que queria entrar a un duelo no podia depositar USDC —
no habia formulario, no habia flujo, no habia nada. Ahora, el jugador ve
un formulario de deposito, aprueba la cantidad exacta (ej: 10 USDC, nunca
"cantidad ilimitada"), y la transaccion se envia. Cuando el contrato
confirma el deposito, el frontend verifica el evento Deposited (el recibo
digital que emite el contrato) y actualiza el saldo del jugador. Si la
transaccion falla por falta de aprobacion, el usuario ve un mensaje claro
en español, no un error criptico.

### Como se verifico

- 6 tests escritos (TDD RED → GREEN → REFACTOR), 6/6 pasando
- 5 tasks SDD completadas
- Archivos creados:
  - apps/web/src/wallet/deposit-form.tsx
  - apps/web/src/wallet/deposit-flow.test.ts
  - apps/web/src/wallet/parse-deposit-event.ts
- sdd-verify: 5/5 requisitos cumplidos

### Fuentes consultadas
- Context7: Wagmi v2 useSimulateContract, parseEventLogs
- grep.app: useSimulateContract patterns in TypeScript repos
- Skills: usdc-erc20-approval (exact approval pattern), frontend-web3 (Wagmi v2 hooks)

━━━ Paso 13/14: Guardar aprendizajes Engram ━━━
[ENGRAM] mem_save:
  title: "Implemented USDC deposit flow with exact approval"
  type: architecture
  scope: project
  topic_key: "wallet/deposit-flow"
  content:
    Que: Implementado deposit flow USDC con exact approval + verificacion on-chain
    Por que: Jugadores necesitan financiar duelos
    Donde: apps/web/src/wallet/deposit-form.tsx, deposit-flow.test.ts
    Aprendido: BigInt serialization en JSON requiere .toString(), parseEventLogs para verificacion

━━━ Cierre del pipeline (14/14 pasos completados) ━━━

[OUTPUT] Pipeline enforce-skills completado.

Proóximos pasos sugeridos (comandos separados, el director decide):
  - enterprise-review  → revisar el diff bajo filtro senior (R0+R1+R3, R2 si MEDIUM)
  - ship               → push + PR + post-merge verification (V1-V5)

Para tareas MODERADO y SUSTANCIAL se recomienda ejecutar enterprise-review
sobre el commit resultante antes de hacer ship.
```

Por defecto se imprimen solo los `[MATCH]`. Para listar TODOS los skills evaluados (`[MATCH]` y `[SKIP]`), invocar con `--verbose-skills`.
