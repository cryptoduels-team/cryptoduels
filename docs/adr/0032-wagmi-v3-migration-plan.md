# La migración a Wagmi v3 espera a que tanto-widget la soporte; hasta entonces wagmi sigue en v2

> Este documento es un plan de migración **bloqueada**. No modifica código.

**Estado**: Bloqueado por dependencia externa
**Fecha**: 2026-11-10
**Confirma**: la advertencia de `apps/web/src/wallet/config/wagmi.ts:8` ("Pin wagmi@^2 — tanto-widget requires v2") y la nota de `frontend-web3/SKILL.md`.
**Afecta a**: `apps/web/package.json` (dep `wagmi`), `apps/web/src/providers.tsx`, 44 archivos que importan de `wagmi`, `@wagmi/core`, `@wagmi/connectors` o `viem/chains`.

## Contexto

Wagmi 2 está instalado en `apps/web/package.json:61` con `"wagmi": "^2"`. El `latest` de npm es **3.7.11** (publicado el 2026-11-03; 3.7.0 salió el 2026-07-06 y 3.0.0 el 2025-11-19 — fuente: `https://registry.npmjs.org/wagmi`, campo `time`). Viem 2.56.7 (pin de proyecto) y `@wagmi/connectors` 6.2.0 en el lockfile.

Wagmi 3 introduce cambios de ruptura que afectan directamente a este proyecto:

1. **Connectors como peer dependencies opcionales** (PR [#4857](https://github.com/wevm/wagmi/pull/4857)). `@wagmi/connectors` deja de ser un paquete "batteries-included"; cada connector requiere su paquete de dependencia externa (`@metamask/connect-evm`, `@coinbase/wallet-sdk`, `@walletconnect/ethereum-provider`, etc.). El proyecto integra Ronin vía `tanto-widget`, que expone un provider de connector propio. No está claro si el paquete connector de Ronin pasará a ser una dep externa o seguirá integrado en `tanto-widget`.

2. **Renombrados de hooks**: `useAccount()` → `useConnection()`, `useAccountEffect()` → `useConnectionEffect()`, `useSwitchAccount()` → `useSwitchConnection()`, `switchAccountMutationOptions` → `switchConnectionMutationOptions`. También `useConnect().connectors` → `useConnectors()`, `useDisconnect().connectors` → `useConnections()`, `useSwitchChain().chains` → `useChains()`.

3. **Renombrado de los mutateFn**: el patrón `const { writeContract: transfer } = useWriteContract()` desaparece. Se pasa a `const transfer = useWriteContract()` y se invoca `transfer.mutate(...)` / `transfer.mutateAsync(...)`, en línea con la terminología de TanStack Query. Esto toca las 44 llamadas a `useWriteContract` del proyecto, que es donde vive el dinero (deposit, withdraw, approve).

4. **TypeScript mínimo 5.9.3** (antes 5.0.4). El proyecto tiene margen: `apps/web` resuelve `npm:@typescript/typescript6@6.0.2`, `apps/worker` 7.0.2.

La superficie de impacto medida en este repositorio:

| Símbolo | Imports |
|---------|---------|
| `useAccount` | 106 |
| `usePublicClient` | 56 |
| `useWriteContract` | 44 |
| `useReadContract` | 43 |
| `http` | 33 |
| `WagmiProvider` | 27 |
| `useConnectorClient` | 20 |
| `useDisconnect` | 14 |
| `useConnect` | 13 |
| `useReadContracts` | 12 |
| `createConfig` | 10 |
| `useWatchContractEvent` | 8 |
| `useSignMessage` | 7 |

También 3 imports de `wagmi/chains`, 1 de `wagmi/query`, 1 de `@wagmi/connectors`. Total: **44 archivos** en `apps/web/src` importan de `wagmi` o sus sub-paquetes.

El vínculo con la integración Ronin se documenta en `AGENTS.md` (USDC, 6 decimales, `approve` exacta), `frontend-web3/SKILL.md` (§1, §4 — provider tree, tanto-widget, Ronin chains), y `ronin-waypoint-integration/SKILL.md` (tanto-widget, connector Ronin, EIP-6963).

**Nota importante**: este ADR no ejecuta la migración. Solo documenta el plan. El código permanece en wagmi v2.

## Bloqueo verificado (2026-11-10)

La migración **no se puede ejecutar hoy**. Cuatro hechos comprobados, no opiniones:

1. **Peer dependency declarada**: `node_modules/@sky-mavis/tanto-widget/package.json`
   declara `"wagmi": "2.x"` y `"viem": "2.x"`. La versión instalada (0.0.5) es la
   última publicada en el registro.
2. **No hay versión con soporte v3, ni publicada ni en camino**: el registro lista
   hasta `0.0.5`; el tag `tanto-widget/0.0.6` del repo (2026-02-06) tampoco está
   publicado y su `package.json` sigue declarando `"wagmi": "2.x"`.
3. **No es solo un aviso de peer**: el `dist` del widget usa `useAccount` 101 veces,
   además de `useConnect`, `useDisconnect` y `connectors`. En wagmi v3 `useAccount`
   no existe (se renombró a `useConnection`), así que el widget fallaría en runtime,
   no solo en la instalación.
4. **El costo de rodearlo no es asumible**: instalar wagmi v3 con
   `--force`/overrides deja una combinación que el proveedor no soporta en el camino
   del dinero; sustituir tanto-widget obliga a reimplementar Ronin Wallet, el flujo
   keyless de Ronin Stash y el on-ramp de Ronin Pay.

**Qué desbloquea la migración**: que `skymavis/tanto-kit` publique una versión de
`tanto-widget` cuyo peer sea `wagmi: 3.x`. Ese es el disparador, y se comprueba con
`node -e "console.log(require('@sky-mavis/tanto-widget/package.json').peerDependencies)"`
sobre la versión nueva, no leyendo notas de release.

**Mientras tanto, preparación segura y sin riesgo** (no es la migración): extraer los
hooks de wagmi que hoy se importan en 44 archivos detrás de los puertos de
`apps/web/src/wallet/` (ADR-0030, hexagonal). Eso reduce la superficie de la Fase 2 a
unos pocos módulos y hace que el día del desbloqueo el cambio sea de un solo adaptador.

## Decisión

Se migra en un PR dedicado **cuando** exista una versión de tanto-widget con peer
`wagmi: 3.x`. Hasta entonces el pin `wagmi: ^2` se mantiene y este ADR es la razón
documentada. Las fases de abajo son el plan ya listo para ese día:

**Fase 1 — Inventario de connectors y fijación de peer dependencies**

1. Listar qué connectors usa el proyecto a través de tanto-widget (Ronin Wallet, WalletConnect, inyectados EIP-6963).
2. Determinar si tanto-widget v3 integra su propio connector de Ronin o si se requiere instalar un paquete connector externo.
3. Si se requiere paquete externo: añadir la dependencia al `package.json` correspondiente.
4. Verificar que el `createConfig` o `getDefaultConfig()` de tanto-widget sigue compilando con las nuevas dependencias peer.

Esta fase es prerrequisito: no se puede renomiar hooks ni usar las nuevas APIs si el proyecto no compila con las deps correctas.

**Fase 2 — Renombrados mecánicos `useAccount` → `useConnection`**

Un PR exclusivo con solo los renombrados:

1. `useAccount()` → `useConnection()` (106 ocurrencias).
2. `useAccountEffect()` → `useConnectionEffect()`.
3. `useSwitchAccount()` → `useSwitchConnection()`.
4. `switchAccountMutationOptions` → `switchConnectionMutationOptions`.
5. `watchAccount()` → `watchConnection()`.

Este cambio es mecánico y seguro: un rename masivo con `grep` + `edit` en cada archivo tocado. El diff es predecible (no cambia lógica, solo nombres de import y calls). Por eso va en PR separado: protege la revisión de este PR (y de la migración de connectors) de confundirse con los renombrados.

**Fase 3 — `connectors`/`chains` a `useConnectors`/`useConnections`/`useChains`**

1. `useConnect().connectors` → `useConnectors()`.
2. `useDisconnect().connectors` → mapear `.connector` sobre `useConnections()`.
3. `useSwitchChain().chains` → `useChains()`.

Casi todas las ocurrencias son en `providers.tsx` y archivos de configuración de wallets.

**Fase 4 — Verificación E2E de wallet y flujos de fondos**

1. Conectar wallet (Ronin Wallet via tanto-widget) en Saigon.
2. Ejecutar flujo de `approve` + `deposit` USDC (verify contra `AGENTS.md`: exact approval, `parseUnits(amount, 6)`).
3. Ejecutar flujo de `withdraw` (verify contra `AGENTS.md`: log estructurado, `action`, `playerId`, `amount`, `txHash`).
4. Conectar y desconectar (verify `useDisconnect` / `useConnections` funciona).
5. Cambiar de chain (verify `useChains` y `useSwitchChain` / `useSwitchConnection` funcionan).
6. Firma de mensaje SIWE (verify `useSignMessage` si se usa).

## Consecuencias

**Positivas**
- El proyecto usa la versión latest de wagmi, con los fixes de seguridad y estabilidad de 3.7.x.
- La API de hooks se alinea con `viem` (nomenclatura `Connection` unificada).
- Los tests de E2E cubren los flujos de dinero tras la migración.

**Negativas y costes**
- **Fase arriesgada: la Fase 1**. El modelo de peer dependencies puede requerir instalar un paquete connector externo para Ronin. Si el connector de Ronin no se publica como paquete independiente, podría ser necesario que `tanto-widget` lo integre y publicar una nueva versión. Eso añade un bloqueo externo (dependencia de `skymavis/tanto-kit`) fuera del control del equipo.
- La Fase 2 (renombrados) toca 44 archivos y es una operación masiva pero mecánica. El riesgo es de revisión: un diff grande es más difícil de revisar, por eso se aísla en su propio PR.
- TypeScript ≥5.9.3 es requisito. El proyecto ya tiene margen (TypeScript 6+ en `apps/web`), pero hay que verificar que las dependencias del proyecto lo soportan.
- Si tanto-widget no publica compatibilidad con wagmi v3, la migración queda bloqueada
  externamente: eso es exactamente el estado en la fecha de este ADR (ver «Bloqueo
  verificado»).

**Riesgos operativos**
- **Flujos de dinero**: `approve`, `deposit`, `withdraw` tocan USDC (6 decimales). `AGENTS.md` exige `approve` exacta (nunca `MaxUint256`) y logs estructurados. Cualquier regression en estos flujos es crítica. Por eso la Fase 4 es obligatoria y con E2E en Saigon.
- **Concurrencia de connectors**: el modelo de peer dependencies significa que cada connector es su propio paquete. Si tanto-widget expone múltiples connectors (Ronin Wallet, WalletConnect, Safe), cada uno debe compilar como dep peer separada.

## Alternativas consideradas

1. **Quedarse en wagmi v2 indefinitely.** Coste: sin los parches de seguridad de v3, sin soporte para los connectors nuevos (`@metamask/connect-evm`, etc.), y la comunidad de wagmi prioriza v3. Si tanto-widget nunca actualiza, se bloquea la migración externamente. Se re-evalúa cuando el riesgo de no actualizar supere el costo de mantener dos versiones.

2. **Migrar de golpe en este PR (con el de correcciones de skills).** Rechazada: el diff mezclaría la migración de connectors, los renombrados y las correcciones de skills en un PR irrevisable. La migración wagmi requiere una revisión de seguridad separada porque toca flujos de fondos.

3. **Cambiar a otra librería de hooks de wagmi** (por ejemplo, `viem` pura). Rechazada: fuera del alcance de este repo. Wagmi proporciona la capa de React que `viem` no cubre; no hay alternativa ligera que reemplace los hooks, el manejo de estado de conexión y la gestión de chains del proyecto.

## Criterios de aceptación

- **Type-check**: `pnpm --filter web type-check` pasa sin errores de tipo relacionados con wagmi.
- **Suite web**: `pnpm --filter web test:run` pasa completa.
- **E2E wallet**: los flujos de `approve`, `deposit`, `withdraw` funcionan en Saigon con wallet conectada (Ronin Wallet vía tanto-widget).
- **Cero `useAccount`**: `grep -r "useAccount" apps/web/src` no devuelve matches de importación de `wagmi` (ignorar `useAccount` en comentarios o strings).
- **Cero `mutateFn`**: `grep -r "mutateFn" apps/web/src` no devuelve matches.
- **Cero `connectors` en hooks**: `grep -r "useConnect()\.connectors\|useDisconnect()\.connectors\|useSwitchChain()\.chains" apps/web/src` no devuelve matches.

## Ejecución

Cada fase se ejecuta en su propio PR, separado del PR de verificación de juegos y de las correcciones de skills. La Fase 1 es prerrequisito para las demás.

### Verificación exigida antes de dar la migración por cerrada

- [ ] `pnpm --filter web type-check` pasa sin errores de tipo de wagmi.
- [ ] `pnpm --filter web test:run` pasa completa.
- [ ] E2E wallet en Saigon: conectar → `approve` + `deposit` → `withdraw`.
- [ ] `grep` de `useAccount` en `apps/web/src` no importa de `wagmi`.
- [ ] `grep` de `mutateFn` en `apps/web/src` no devuelve matches.
- [ ] `pnpm --filter web exec vitest run --reporter=verbose` (o equivalente autorizado).

Si cualquiera falla, la fase correspondiente se corrige antes de merge.

---

**Este documento es un plan. No modifica código.** La migración real se ejecuta en los PRs de cada fase, no en este.