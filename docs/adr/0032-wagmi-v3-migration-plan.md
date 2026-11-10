# La migración a Wagmi v3 se ejecuta por fases en PR separados; no se migra en este PR

> Este documento es un plan de migración. No modifica código.

**Estado**: Aceptado
**Fecha**: 2026-11-10
**Supersede**: la advertencia en `AGENTS.md` (pnpm `wagmi: ^2`) y `frontend-web3/SKILL.md` (§14 y §12) que indican que `wagmi: ^2` debe quedarse pinado hasta que `tanto-widget` publique compatibilidad.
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

## Decisión

Se ejecuta la migración en un PR dedicado, separado del PR de las correcciones de skills y del PR de verificación de juegos. El plan se divide en fases executables:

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
- Si tanto-widget aún no es compatible con wagmi v3, la migración se bloquea externamente.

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