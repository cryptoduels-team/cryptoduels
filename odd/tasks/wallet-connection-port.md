# wallet-connection-port — cerrar la costura de wallet para que la migración a wagmi v3 sea un solo punto

La app lee el estado de wallet por dos caminos: la costura propia
(`wallet/context/WalletContext.ts` → `useWallet()`) y los hooks de wagmi
directamente. Este trabajo cierra la costura para el estado de conexión, para que el
día que wagmi v3 sea posible (ADR-0032, hoy bloqueado) el cambio sea un adaptador y
no 41 llamadas repartidas.

## Specs

- **S1**: "procede con lo pendiente (fusionar y luego mover los hooks), aplicando
  mejores prácticas y estándares de la industria 2026"
- **S2** (criterio del repo, `ADR-0031` §2): un módulo gana puertos y adaptadores solo
  si **un test existente mockea la dependencia** para poder correr, o si necesita
  **dos implementaciones** de la misma operación. Aquí se cumplen los dos: 29 tests
  mockean `wagmi`, y la costura ya tiene dos implementaciones reales (provider de
  wagmi y provider mock).
- **S3** (ADR-0031 §1): no se inventan capas. `useWallet()` ya existe; el trabajo es
  completarlo, no añadir un puerto paralelo.

## Decisión de alcance (medida, no estimada)

| Grupo | Archivos | Acción |
|---|---|---|
| Solo leen `address` de `useAccount`, siempre bajo `WalletShell`, con test | **11** | Migrar a `useWallet().address` |
| Bridges (`Web3WalletBridge`, `IntegrationWalletBridge`, `MockWalletProvider`) | 3 | **No tocar**: son el adaptador y ahí vivió el bug de handshake de integración (enganr #1614) |
| `ws/hooks/useWebSocket.ts` | 1 | **No tocar**: necesita `useConnectorClient` (gate del WS) y `useSignMessage` (SIWE). Fuera del estado de conexión |
| Solo lectura on-chain (`useReadContract(s)`, `usePublicClient`) | 6 | **No tocar**: no son estado de wallet |
| `wallet/config/wagmi.ts` | 1 | **No tocar**: configuración |

Ningún cambio en `WalletContextValue` ni en los providers: el contrato actual ya
cubre `address`. Eso elimina el riesgo de tocar el handshake.

**Valor medido**: `useAccount` pasa de **41 usos en 24 archivos** a **~4 usos en los
3 bridges y `useWebSocket`** — que es exactamente la superficie que el adaptador debe
absorber cuando se desbloquee v3.

## Tasks

| ID | Spec | Qué | Commit |
|---|---|---|---|
| T1 | S1, S2, S3 | Migrar los 11 consumidores de `address` a `useWallet()`, con sus tests actualizados al contrato de la costura (provider real o `WalletContext.Provider`), nunca a un mock nuevo de wagmi | C1 |
| T2 | S1 | Medir antes/después y dejar el número en el commit + verificación (type-check, tests web, `check:layers`) | C1 |

## Los 11 archivos (del inventario)

`duel-intent/useOpenIntent.ts`, `duel-intent/useJoinIntent.ts`,
`duel-intent/useCreateDuelIntent.ts`, `duel-intent/useCancelIntent.ts`,
`duel-intent/ui/DuelIntentSection.tsx`, `duel-intent/ui/JoinIntentPanel.tsx`,
`duels/hooks/useDuelResultVerification.ts`, `lobby/ui/PlayerDuelPanel.tsx`,
`wallet/withdraw/WithdrawPage.tsx`, `wallet/balance/WalletOverviewInner.tsx`,
`wallet/hooks/useWithdrawFlow.ts`, `wallet/hooks/useDepositFlow.ts` (12 entradas: el
inventario marca 11 «seguros» y lista ambos flujos; se migran los que solo leen
`address`).

## Trampa conocida (de Engram #5389)

Cambiar de dónde se lee `address` **rompe tests que mockeaban wagmi**: el mock deja de
alimentar al componente y aparece `address: null`. La corrección no es añadir otro
mock, es envolver en el provider real (o en `WalletContext.Provider` con el valor
necesario). Ya ocurrió una vez con 43 tests.

## No-goals

- No se toca ningún bridge ni el contrato de `WalletContextValue`.
- No se migra `useWebSocket` (SIWE y gate del WS).
- No se toca la configuración de wagmi ni la versión de la dependencia (bloqueada,
  ADR-0032).

## Hallazgos preexistentes: cerrados en esta rama

- `apps/web/src/duels/hooks/useDuelResultVerification.ts` tenía **431 líneas** en `main`
  (tope 400) y este cambio lo dejaba en 432. Ahora son **382**: el concern de
  `sessionStorage` se movió a `useDuelVerificationPersistence.ts` y el vocabulario del
  estado a `duels/lib/duel-verification-state.ts`, sin ciclo de imports y con la misma
  conducta (mismas claves, mismo TTL, mismos puntos de limpieza).
- El mismo archivo registraba los saltos de fondos con `console.error`, que no sale del
  navegador. Ahora van por `logEvent()`, el camino de telemetría del proyecto, así que
  llegan al rastro estructurado que pide la regla de logging. Los dos tests que fijaban
  la llamada a consola ahora fijan el evento enviado (en rojo antes del cambio).
- Los tres `eslint-disable` de esa ruta ahora dicen por qué existen.

## Nota de slice

El commit de la migración son 848 líneas (12 consumidores + 12 tests), por encima del
slice de ~400. No se parte: separar los tests del comportamiento que fijan es
justamente lo que el repo prohíbe, y el cambio es una sola unidad mecánica (una
sustitución de fuente de dato) verificable por type-check y por la suite completa.

## Log

- **L1** (verbatim): "procede con lo pendiente (fusionar y luego mover los hooks),
  aplicando mejores prácticas y estándares de la industria 2026."
- **L2**: PR #1652 (ADR de bloqueo de wagmi v3) fusionado antes de empezar; rama
  `feat/wallet-connection-port` desde `main` `cf9830d6`.
- **L3**: la costura ya existía (`useWallet()` con dos implementaciones). El trabajo se
  reencuadra de «crear puerto» a «completar el que hay», y se descarta tocar los
  bridges por riesgo del handshake de integración.
