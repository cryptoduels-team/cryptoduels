---
name: deployment-strategies
description: Estrategias de deploy para produccion en CryptoDuels. Canary, blue-green, rolling, preview deployments, feature flags, rollback instantaneo, progressive rollout con observabilidad, UUPS contract upgrades, y TVL cap soft launch. Use when planning deploys, reducing deployment risk, setting up preview environments, implementing progressive rollout, or upgrading on-chain contracts. Triggers on canary-deploy, blue-green, rolling-deployment, preview-deployment, rollback, progressive-rollout, deploy-strategy, zero-downtime-deploy, deploy-risk, contract-upgrade, UUPS-upgrade, TVL-cap, soft-launch.
trigger: "cuando planifiques deploys, canary, blue-green, rollback, progressive rollout, o upgrades de contrato"
scope: shared
auto_invoke:
  - "planificar estrategia de deploy"
  - "configurar canary/blue-green"
  - "implementar rollback instantaneo"
  - "progressive rollout con observabilidad"
  - "upgrade de contrato UUPS"
  - "soft launch con TVL cap"
  - "deploy del worker en Railway"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Deployment Strategies

> Verificado: 2026-11-24. Nov 2026: **Railway incident Oct 2026** (commits empujados durante la pausa de builds NO se desplegaron → re-deploy + rotar credenciales CLI/CI); **Railway Config as Code deprecado** (IaC `.railway/railway.ts`, cutoff hard 2026-12-01); **Vercel** deployment check de feature flags (23-nov) y request bodies de Functions a 20 MiB (20-nov, Public Beta); **OZ contracts-upgradeable v5.7.0** (29-jul-2026) es el ultimo stable y coincide con el pin del proyecto; v5.6 exige `initialize()` en construccion de proxies. Anterior: 2026-09-22. Hardhat 3.13.0 `--tolerance` para snapshot-check, hardhat-deploy ^2.0.23 (rocketh peer-only), rocketh-export `NoDeploymentsError`/`NoOutputPathError` → exit 1, Sourcify 4.0.0 (API v1 eliminada), rocketh `--reset` rechazado en fork, Vercel Elastic Build Machines (Sep 3), Railway sealed variables (May 2026). Frontend (Vercel Rolling Releases + Skew Protection + Instant Rollback) actualizado con CLI docs 2026-06-30.
> Sep 2026: **Railway Feature Flags** — flags nativos en Railway (Jul 2026) como complemento ligero a blue-green manual para toggles del worker (matchmaking, operator wallet, anti-cheat). [fuente: https://railway.com/changelog/2026-07-10-feature-flags]
> Sep 2026: **Vercel Elastic Build Machines** — mÃ¡quinas de build elÃ¡sticas optimizadas para monorepos, con caching distribuido y build paralelo por workspace. Recomendado para CryptoDuels Turborepo monorepo. [fuente: https://vercel.com/changelog/elastic-build-machines-2026-09-03]
> Sep 2026: **Sourcify 4.0.0** — API v1 eliminada, migrar a v2. Afecta verificación on-chain de contratos en Ronin post-deploy. [fuente: https://github.com/argotorg/sourcify/pull/2877]
> Aug 2026: **Vercel Free Domain** — nuevos planes Pro incluyen free domain por primer anio en 6 TLDs (changelog 2026-08-07). Relevante para estrategia de deploy si se despliega dominio propio en Pro sin costo adicional.
> Jul 2026: **rocketh `--reset` rechazado en fork** — hardhat-deploy / rocketh ya no permite `--reset` en modo fork, previniendo estado inconsistente. [fuente: rocketh 0.21.0]

> Reducir el riesgo de cada deploy. El deploy perfecto no existe — pero el rollback rapido si.

## NEVER-PAUSE Invariant (obligatorio leer primero)

Ninguna estrategia de rollout puede pausar `withdraw` ni `cancelDuel` para el usuario. Esto aplica a los tres layers:

| Layer | Restriccion |
|---|---|
| **Frontend** | Feature flags NO pueden bloquear la UI de withdrawal ni cancelacion |
| **Worker** | Blue-green switch: el service standby debe estar warm antes del flip; no gap de WS |
| **Contrato** | Upgrade UUPS: `withdraw` y `cancelDuel` no pueden modificarse sin timelock completo |

> Cross-ref: `resilience-patterns` — circuit breaker no puede aplicarse a withdrawal paths.

---

## Rollout Rings (CryptoDuels)

Terminologia unificada con `redesign-skill` Q2 2026:

| Ring | Descripcion | Criterio de avance |
|---|---|---|
| **Ring 0** | Saigon testnet — flujo completo deposit → duel → resolve → withdraw | Sin errores en flujo completo; invariante on-chain verificada |
| **Ring 1** | Mainnet, wallets en allowlist (equipo + testers) | Metricas baseline estables 24h; 0 errores criticos |
| **Ring 2** | GA — apertura publica | SLO cumplidos en Ring 1; TVL cap activo como red de seguridad |

Los Rollout Rings aplican tanto a deploys de frontend como a upgrades de contrato. Para el worker, el ring es mas simple: staging Railway → production Railway.

---

## Arbol de Decision

```
¿Que tipo de cambio vas a deployar?

├── Cambio visual o de UI
│   └── Preview deployment + revision manual → Ring 0/1 con feature flag
│
├── Feature nueva (frontend)
│   └── Feature flag desactivado → deploy → activar por rings
│
├── Cambio de worker (logica de duelo, WS, operator)
│   └── Blue-green Railway: standby warm → healthcheck → flip → drain activo
│
├── Upgrade de contrato UUPS
│   └── Ring 0 (Saigon full flow) → Ring 1 (multi-sig timelock mainnet) → Ring 2
│       → TVL cap activo durante todo Ring 1
│
├── Cambio de infraestructura (DB, env vars, config)
│   └── Expand-contract: agregar primero, migrar, limpiar despues
│
├── Hotfix critico
│   └── Deploy directo + monitoreo inmediato + rollback listo
│
└── Cambio de bajo riesgo (copy, config, style)
    └── Deploy normal + verificacion basica
```

---

## Estrategias por Layer

### Layer 1 — Frontend (Vercel)

#### Vercel Elastic Build Machines (Sep 2026, recomendado para monorepos)

Máquinas de build elásticas con caching distribuido y build paralelo por workspace. Diseñadas para optimizar monorepos como CryptoDuels con Turborepo.

**Para CryptoDuels:**
- Build de `apps/web` y `apps/worker` en paralelo (aprovecha Turborepo cache)
- Caching de dependencias distribuido entre workers
- Reduce CI build time en ~30-40% para monorepos medianos

**Configuración:** no requiere cambios en `vercel.json` — se activa automáticamente en planes Pro+ cuando Turborepo está detectado. [fuente: https://vercel.com/changelog/elastic-build-machines-2026-09-03]

> **Nota:** no requiere acción del dev. Vercel detecta Turborepo y aplica automáticamente. Verificar en Vercel dashboard → Settings → Build & Development → Build Machines.

---

#### Vercel Rolling Releases (nativo, GA 2026)

La forma recomendada de hacer canary en Vercel sin middleware custom. Divide el trafico a nivel de plataforma. Disponible en Pro y Enterprise.

**Configurar rolling releases para el proyecto** (solo una vez):

```bash
# Modo manual — el director valida antes de avanzar (recomendado para CryptoDuels)
vercel rolling-release configure --enable --advancement-type=manual-approval --stage=10 --stage=50

# Modo automatico — auto-avance por tiempo (5m entre stages)
vercel rolling-release configure --enable --advancement-type=automatic --stage=10,5m --stage=50,10m
```

**Flujo de rollout** (cada deploy a prod):

```bash
vercel deploy --prod                                     # crea release candidate
vercel rolling-release start --dpl=<deployment-id>       # arranca el rollout (idempotente)
vercel rolling-release approve --dpl=<deployment-id> --currentStageIndex=0  # avanza stage
vercel rolling-release complete --dpl=<deployment-id>    # promociona a 100%
vercel rolling-release abort --dpl=<deployment-id>       # corta y vuelve a la base
```

**Ejemplo completo (modo manual):**

```bash
# 1. Deploy a produccion (activa rolling release si esta configurado)
vercel deploy --prod

# 2. Verificar metrics en el dashboard (no existe `vercel rolling-release fetch`)

# 3. Avanzar stage por stage (manual)
vercel rolling-release approve --dpl=dpl_abc123 --currentStageIndex=0
vercel rolling-release approve --dpl=dpl_abc123 --currentStageIndex=1

# 4. Completar o abortar
vercel rolling-release complete --dpl=dpl_abc123
# o
vercel rolling-release abort --dpl=dpl_abc123
```

> **Nota:** `vercel rolling-release start` es idempotente. Si un rolling release ya esta activo para el mismo `canaryDeploymentId`, la request tiene exito y devuelve el estado actual. No avanza stages ni completa el rollout. [fuente: https://vercel.com/docs/cli/rolling-release]

> **Nota:** `vcrrForceCanary=true` y `vcrrForceStable=true` en la URL fuerzan el cookie de rolling release para testing manual de canary/stable. [fuente: https://vercel.com/docs/rolling-releases]

**Siempre activar Skew Protection junto a Rolling Releases** — sin esto, un usuario puede cargar HTML de v1 y golpear una API de v2, rompiendo Server Actions.

#### Preview Deployments

Cada push genera una URL con la app funcionando. La herramienta mas subestimada del stack:

```
Push a branch → Vercel auto-deploya → URL unica
PR abierto    → URL visible en el PR → revision visual
Merge a main  → Deploy a produccion automatico
```

**Workflow para CryptoDuels:**
1. Desarrollar en branch de feature
2. PR abierto → review en preview URL (Ring 0 manual)
3. Aprobacion → merge → deploy produccion (Ring 2 si pasa feature flag check)

#### Skew Protection

Codifica el `deploymentId` en el HTML. Las llamadas posteriores (Server Actions, RSC payloads) se rutean al deployment que sirvio la pagina. Cero codigo, activar en Settings → Advanced.

- Pro: 12 horas de proteccion
- Hard navigation actualiza al deployment mas reciente (limpia clientes stale)
- **`__vdpl` cookie** — para sesiones de larga duracion (pantalla de juego activa), Vercel establece esta cookie que fija el cliente al deployment actual hasta que se cierra la sesion. Sin esto, un usuario jugando un duelo de 10+ minutos podria ser ruteado a un deployment diferente entre llamadas WS/Server Actions. Comportamiento zero-config en Next.js 14.1.4+ (Pro/Enterprise, max age configurable — default 1 dia, max 60 dias para bots). [fuente: https://vercel.com/docs/rolling-releases/skew-protection]

#### Retention Policy ↔ Skew Protection Interplay

La retention policy de Vercel (numero de deployments retenidos) limita el max age de Skew Protection. Si la retention policy es de 30 dias, Skew Protection no puede retrotraer mas alla de esa ventana — los deployments viejos se purgan y los clientes stale pierden referencia. Configurar ambos de forma coherente: [fuente: https://vercel.com/docs/retention/retention-policy]

---

#### Vercel Nov 2026 — changelog relevante para deploy

- **Deployment check de feature flags** (23-nov-2026): Vercel valida flags como parte del deploy check. Si CryptoDuels usa `@vercel/flags`, los flag references rotos bloquean el deploy — verificar flags en CI antes de promover a produccion. [fuente: https://vercel.com/changelog]
- **Functions: request bodies hasta 20 MiB** (20-nov-2026, Public Beta): relevante solo si se anade un route handler con payload grande; no afecta al flow principal (WS + Server Actions ligeros). [fuente: https://vercel.com/changelog]

#### Instant Rollback (Vercel)

Vercel Instant Rollback permite revertir a cualquier deployment previo en segundos, sin CLI. Disponible en Pro y Enterprise (rollback a cualquier deployment aliased a prod). Hobby: rollback al deploy inmediatamente previo. [fuente: https://vercel.com/docs/instant-rollback]

**Ciclo completo de rollback en Vercel:**

| Metodo | Uso |
|---|---|
| `vercel promote <deployment-id>` (CLI) | Undo un rollback — restaura auto-assign de dominios |
| Dashboard → Deployments → Instant Rollback | Rollback manual rapido (equipo disponible) |
| Dashboard → Production tile → Undo Rollback | Restaurar despues de rollback |
| API → `POST /v1/projects/{projectId}/rollback/{deploymentId}` | Rollback via infra automation |
| API → `POST /v1/projects/{idOrName}/rolling-release/complete` | Completar rolling release (promociona canary a 100%) |

> **Importante:** despues de un rollback, Vercel desactiva auto-assign de dominios. Nuevos pushes a la rama de prod NO se despliegan automaticamente. Para restaurar comportamiento normal, usar `vercel promote` o el boton "Undo Rollback" en el dashboard. [fuente: https://vercel.com/docs/instant-rollback]

> Cross-ref: checklist pre-deploy incluye "Rollback plan: `vercel promote` o Dashboard → Instant Rollback"

#### Deployment Protection (Vercel)

Vercel Deployment Protection añade una capa de autentificacion antes de que un deployment sea accesible. Se usa para protejer deployments de preview y staging (NO produccion).

**Uso en CryptoDuels — Ring 0 (preview):**

```
Configuración → Deployment Protection → Vercel Authentication
  → Proteger solo branches "Preview" (NO "Production")
  → Solo miembros del team pueden acceder
```

- Para preview deployments: habilitar **Vercel Authentication** o **Password Protection**
- Para produccion: NO usar deployment protection — siempre accesible
- Si un deployment esta protegido, los usuarios sin acceso ven una pantalla de login

**Integracion con Rollout Rings:**

| Ring | Proteccion | Configuracion |
|---|---|---|
| Ring 0 (Saigon / preview) | Vercel Auth o Password | Proteger preview deployments |
| Ring 1 (allowlist) | Ninguna — accion por rollout | Rolling Release 10% → manual approval |
| Ring 2 (GA) | Ninguna | 100% de trafico |

> **Cuidado:** si un preview deployment protegido se promueve a produccion accidentalmente, la app queda inaccesible. Verificar que no haya proteccion activa antes de completar un rolling release. [fuente: https://vercel.com/docs/security/deployment-protection]

---

### Layer 2 — Worker (Railway)

Railway no tiene canary nativo. La estrategia es **blue-green manual con dos services**.

#### Blue-Green en Railway

```
[service: worker-active]  ← recibe trafico real (WS + HTTP)
[service: worker-standby] ← nueva version deployada aqui primero
```

**Flujo de upgrade:**

```
1. Deployar nueva version en worker-standby
2. Esperar healthcheck OK en worker-standby
   (configurar HEALTHCHECK_PATH=/health en Railway)
3. Verificar: conectar 2 clientes WS al standby y ejecutar duel flow
4. Flip: redirigir trafico a standby (update env WORKER_URL en frontend/Vercel)
5. Drain: worker-active recibe SIGTERM, espera RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30
6. worker-active pasa a standby (version anterior, lista para rollback)
```

**Variables Railway criticas:**

```
RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30   # graceful shutdown
RAILWAY_DEPLOYMENT_OVERLAP_SECONDS=10   # overlap minimo para zero-downtime
```

#### Railway Sealed Variables (May 2026)

Railway introduce variables selladas (sealed variables) que se cifran en repositorio y se descifran en Railway, resolviendo el problema de compartir secrets con el equipo sin exponerlos en git. [fuente: Railway docs, May 2026]

**Para CryptoDuels worker:**
- `PRIVATE_KEY` del operator wallet → sealed variable Railway
- `RPC_URL` con credenciales → sealed variable Railway
- `REDIS_URL` → sealed variable Railway

**Workaround con reference template** (para env vars que no son secrets): usar `.env.reference` como plantilla, con `.env` real gitignored. Cada miembro del equipo crea su `.env` desde el reference.

> Cross-ref: `secrets-management` para políticas de secretos en CI/CD y Vercel/Railway

**Rollback:**

Si el nuevo worker falla, el flip es simplemente actualizar `WORKER_URL` de vuelta al service anterior. El service anterior sigue warm.

**Limitacion Railway con volumenes:** cuando hay un volumen montado, Railway previene multiples deployments activos simultaneos — habra downtime breve. Para el worker sin estado persistente en volumen esto no aplica.

**NEVER-PAUSE check pre-flip:** antes de redirigir trafico, verificar que el standby responde a `/health` Y que `/withdraw` endpoint es alcanzable (smoke test).

#### Railway Incident Oct 2026 — re-deploy y rotacion de credenciales

Incidente de seguridad 21-oct-2026: builds pausados desde 20-oct-17:03 UTC hasta 22-oct-22:49 UTC. **Los commits empujados durante la pausa NO se desplegaron.** Consecuencias operativas para rollback/redespliegue del worker:

1. **Verificar estado de deploy antes de rollback:** un `git push` a main durante la pausa no garantiza un deploy activo; confirmar en el dashboard que el service corre la revision esperada antes de tratar de revertir a ella.
2. **Re-deploy explicito:** los commits perdidos requieren un nuevo push / `railway up` post-incidente; no se recuperan solos.
3. **Rotar credenciales:** reconstruir tokens CLI y secrets de CI que pudieran haber estado expuestos durante la ventana del incidente.

> [fuentes: https://blog.railway.com/p/incident-report-october-security-incident, https://blog.railway.com/p/security-disclosure-recommendation-recover-failing-deploys]

#### Railway Config as Code — deprecado, IaC obligatoria (cutoff 2026-12-01)

El formato Config as Code (`railway.json`) esta deprecado; la via recomendada es el IaC en `.railway/railway.ts`, con **cutoff hard 2026-12-01**. `drainingSeconds` y demas config del worker deben vivir en el IaC, no en `railway.json`.

> [fuente: https://docs.railway.com/config-as-code]

#### Railway Feature Flags (Jul 2026, nativo)

Railway ofrece feature flags nativos desde julio 2026 — una alternativa ligera a blue-green manual para toggles de comportamiento del worker sin necesidad de redeploy. [fuente: https://railway.com/changelog/2026-07-10-feature-flags]

**Casos de uso en CryptoDuels worker:**
- **Matchmaking:** activar/desactivar un game type sin redeploy (ej. desactivar Chess si hay bug en anti-cheat)
- **Operator wallet:** togglear transiciones de wallet (ej. pausar operator tx sin matar el servicio)
- **Rate limits:** ajustar limites de conexion WS por entorno sin restart
- **Anti-cheat:** activar deteccion agresiva en Ring 1, relajar en Ring 0

**Flujo recomendado (complementa blue-green, no lo reemplaza):**
1. **Feature flag** = cambio de comportamiento SIN redeploy (toggle rapido, rollback instantaneo)
2. **Blue-green** = cambio de version con redeploy (nueva logica, nuevo codigo)
3. Usar flag para cambios operacionales; usar blue-green para cambios de codigo

**Limitaciones:**
- Flags controlan comportamiento del servicio, no versiones de codigo
- No sustituyen blue-green para upgrades de worker con nueva logica
- Flags no persisten entre reinicios del servicio (configurar defaults en env vars)

> Cross-ref: `resilience-patterns` para graceful shutdown durante toggles, `concurrency-patterns` para toggles concurrentes

---

### Layer 3 — Contratos UUPS (Ronin)

Los contratos son inmutables una vez deployados salvo el upgrade UUPS. Esto exige el proceso mas conservador de los tres layers.

#### Flujo de Upgrade UUPS

```
Ring 0: Saigon (testnet)
  1. Deploy nueva implementacion en Saigon
  2. upgradeToAndCall(newImpl, initData) via proxy
  3. Ejecutar flujo completo: deposit → duel → resolve → withdraw
  4. Verificar invariante: sum(balances) + sum(escrows) == USDC.balanceOf(contract)
  5. Si todo OK → pasar a Ring 1

Ring 1: Mainnet (multi-sig + timelock)
  6. Proponer upgrade en Gnosis Safe → timelock mínimo 24-48h
     (cross-ref: gnosis-safe-multisig)
  7. Durante timelock: comunicar a usuarios (transparencia)
  8. Confirmar firmas necesarias → ejecutar upgrade
  9. Smoke tests inmediatos en mainnet (read-only first)
  10. TVL cap activo durante todo Ring 1

Ring 2: GA
  11. Incrementar TVL cap via setTier() gradualmente
  12. Monitorizar invariante on-chain post-upgrade
```

**Riesgos criticos UUPS:**

| Riesgo | Descripcion | Mitigacion |
|---|---|---|
| **Silent death (bricking)** | Nueva impl sin `upgradeTo` → proxy inmutable para siempre | Verificar `proxiableUUID` antes de deploy; test en fork mainnet |
| **Storage corruption** | Reordenar variables de estado → corrupcion silenciosa | Append-only: nunca reordenar, solo anadir al final; usar `__gap` |
| **Initializer sin deshabilitar** | Llamar `initialize()` dos veces | `_disableInitializers()` en constructor de la impl |
| **Admin key unico** | Un privkey controla `upgradeTo` | Multi-sig obligatorio en mainnet (cross-ref: gnosis-safe-multisig) |

**Versiones OpenZeppelin (pin del proyecto: v5.7.0):**

- OZ contracts-upgradeable **v5.7.0** (29-jul-2026) es el ultimo stable y coincide con el pin del proyecto. El breaking 6.0 solo existe como tracking issue, sin release. [fuente: https://github.com/OpenZeppelin/openzeppelin-contracts-upgradeable/releases, https://github.com/OpenZeppelin/openzeppelin-contracts/issues/5498]
- **OZ v5.6.0:** `ERC1967Proxy` / `TransparentUpgradeableProxy` exigen `initialize()` en construccion (si no, `ERC1967ProxyUninitialized`). Al desplegar una nueva proxy en Ring 0, el init call es obligatorio.
- **OZ v5.5.0:** `Initializable` / `UUPSUpgradeable` ya no se transpilan en `contracts-upgradeable`; importar de `@openzeppelin/contracts`. Relevante si el upgrade cambia imports.

> [fuente: https://github.com/OpenZeppelin/openzeppelin-contracts-upgradeable/releases]

**Nunca** hacer upgrade en mainnet sin haber ejecutado el flujo completo en Saigon primero.

> Cross-ref: `uups-proxy-patterns`, `deploy-ronin`, `gnosis-safe-multisig`

---

### Herramientas de Deploy de Contratos — Breaking Changes Recientes

#### Sourcify 4.0.0 — API v1 eliminada

**Breaking:** Sourcify 4.0.0 eliminó la API v1 completamente. El endpoint anterior (`/api/v1/...`) ya no está disponible; migrar a la API v2 (`/api/v2/...`). [fuente: https://github.com/argotorg/sourcify/pull/2877]

**Impacto para CryptoDuels:**
- Scripts de verificación post-deploy que usen Sourcify API v1 fallarán
- Verificación via `hardhat-verify` sigue funcionando (internamente usa v2)
- Si tienes un script propio de Sourcify (ej. verificación en CI), actualizar endpoints a v2
- Sourcify dashboard y verificador automático post-deploy no afectan

#### hardhat-deploy ^2.0.23 (peer resolution)

**Breaking:** hardhat-deploy now treats `rocketh` as a peer dependency only — it is no longer a direct dependency. [fuente: hardhat-deploy v2.0.23]

Esto significa:
- Si usas `rocketh` en el proyecto, debe estar explícitamente declarado en `package.json`
- Si NO usas rocketh, el deploy funciona igual (las pairs se resuelven como optional peer)
- `npx hardhat-deploy init` ahora genera `^2.0.x` en package.json

**Importante para CI/CD:** si el pipeline de deploy de contratos depende de `rocketh-export`, verificar que rocketh esté disponible como peer. [fuente: https://github.com/wighawag/rocketh/commit/1fe61e3ddbbd0471edefc3cf6ea1837bdcaae197]

#### rocketh 0.21.0 — `--reset` rechazado en fork

**Breaking:** rocketh ya no permite usar `--reset` en modo fork. El flag era peligroso porque causaba estado inconsistente entre el fork y los deployments. [fuente: rocketh 0.21.0]

**Impacto:**
- Si tenías scripts de deploy con `--reset` en fork, eliminar el flag
- Para reiniciar estado de fork: matar y reiniciar el nodo fork
- En mainnet/testnet (`--network` sin fork) el flag `--reset` sigue funcionando normal

#### hardhat 3.13.0 — `--tolerance` para `--snapshot-check`

**New:** hardhat 3.13.0 añade flag `--tolerance` para `--snapshot-check`, permitiendo establecer thresholds de tolancia en los tests de snapshot. [fuente: https://github.com/NomicFoundation/hardhat/pull/8487]

**Relevante para CI/CD:** los deployment gates en CI pueden usar snapshot-checks más flexibles con un threshold configurable, evitando flaky failures en snapshots que varien ligeramente entre ejecuciones.

```bash
# Ejemplo: permitir hasta 5% de diferencia en snapshot de gas
npx hardhat test --snapshot-check --tolerance=5
```

#### rocketh-export — exit 1 en errores críticos

**Breaking:** rocketh-export ahora retorna `exit 1` cuando no hay deployments o no se puede escribir el output path: [fuente: https://github.com/wighawag/rocketh/commit/e985174d4e748c65c52dce2dd9e08d6d24493311]

- `NoDeploymentsError` → sin deployments detectados → `exit 1`
- `NoOutputPathError` → path de output no válido → `exit 1`

**Impacto:** si se tiene un workflow CI que espera `rocketh-export` a pesar de no tener deployments en Saigon (ej. primer deploy), el step ahora fallará con exit code 1. Añadir `|| true` o condicional en el workflow antes de usar export.

---

### TVL Cap — Soft Launch Progresivo

---

#### TVL Cap — Soft Launch Progresivo

El TVL cap (`setTier(amount)`) es el equivalente a un feature flag para contratos. Limita la exposicion economica durante las primeras semanas en mainnet.

**Por que importa (contexto 2026):** el hack de KelpDAO en abril 2026 ($290M) y los exploits de Drift reforzaron que un TVL cap salva el proyecto si hay un bug post-deploy. Con el cap activo, el blast radius esta acotado aunque el contrato sea vulnerable.

**Escalado progresivo recomendado:**

```
Semana 1 (Ring 1 — wallets allowlisted): cap = $1,000 USDC
Semana 2 (Ring 1 ampliado): cap = $10,000 USDC
Semana 3 (Ring 2 — GA): cap = $50,000 USDC
Mes 2: revisar y subir segun metricas de seguridad
```

**El cap no toca `withdraw` ni `cancelDuel`** — esas funciones siempre disponibles (NEVER-PAUSE invariant).

> Cross-ref: `deploy-ronin` para `setTier()` API y tier activation

---

## Feature Flags — Recomendaciones

Para CryptoDuels (1 dev, sin lock-in):

**Opcion recomendada: GrowthBook self-hosted**
- Open-source, gratis, integra con Vercel Edge Config via `@flags-sdk/growthbook`
- Lectura en <5ms p99 desde Edge, sin network call al provider en cada request
- Sin vendor lock-in; compatible con OpenFeature (CNCF standard)

**Alternativa si crece el equipo: Statsig**
- Free tier OK para escala actual, AI-powered rollback automatico
- Si el presupuesto lo permite y se necesita A/B testing serio

**Anti-patron:** LaunchDarkly — solo justificado si el equipo crece a 5+ devs o se necesita enterprise compliance.

**Workflow con feature flags (Rollout Rings via flag):**

```typescript
import { flag } from '@vercel/flags/next'

const newFeature = flag({
  key: 'new-duel-ui',
  decide: async (params) => {
    // Ring 0: solo devtools / wallets de test
    // Ring 1: allowlist de wallets
    // Ring 2: 100%
    return false // desactivado por defecto
  },
})
```

**Ciclo de vida obligatorio:**
1. Crear flag → crear ticket de limpieza simultaneamente (mismo sprint o el siguiente)
2. Ring 0 → Ring 1 → Ring 2 con metricas en cada gate
3. Alcanzado 100%: eliminar codigo condicional y el flag en la siguiente iteracion

---

## Tabla Comparativa de Estrategias

| Estrategia | Layer | Rollback | Complejidad | NEVER-PAUSE safe |
|---|---|---|---|---|
| Rolling Releases (Vercel) | Frontend | `abort` instantaneo | Baja (CLI nativa) | Si — flags no bloquean withdraw |
| Instant Rollback (Vercel) | Frontend | Dashboard/API → segundos | Nula | Si |
| Preview Deploy | Frontend | No aplica | Nula | Si |
| Blue-Green manual | Worker | Flip WORKER_URL | Baja-media | Si — smoke test pre-flip |
| Feature flag | Frontend/Worker | Desactivar flag | Baja | Si — no bloquear paths criticos |
| UUPS upgrade | Contrato | No hay rollback — timelock es la proteccion | Alta | Si — timelock + TVL cap |
| TVL cap progresivo | Contrato | `setTier(0)` pausa deposits | Nula | Si — withdraw siempre activo |

---

## Checklist Pre-Deploy

### Frontend (Vercel)
- [ ] Preview deployment verificado manualmente (Ring 0)
- [ ] Skew Protection activo (Settings → Advanced)
- [ ] Retention policy coherente con Skew Protection max age (ver Vercel dashboard)
- [ ] Rolling Releases configurado para cambios de riesgo medio/alto
- [ ] Feature flags configurados si aplica (path critico: withdraw/cancel NO bloqueados)
- [ ] Alertas de error tracking configuradas
- [ ] Rollback plan: `vercel rollback`, Dashboard → Promote to Production, o API

### Worker (Railway)
- [ ] worker-standby deployado y healthcheck OK (`/health` → HTTP 200)
- [ ] Smoke test: 2 clientes WS conectados, duel flow completo
- [ ] NEVER-PAUSE smoke: `/withdraw` endpoint alcanzable en standby
- [ ] `RAILWAY_DEPLOYMENT_DRAINING_SECONDS=30` configurado
- [ ] Rollback plan: revertir `WORKER_URL` a worker-active (sigue warm)

### Contrato UUPS (mainnet)
- [ ] Ring 0 completo en Saigon (deposit → duel → resolve → withdraw)
- [ ] Invariante on-chain verificada en Saigon
- [ ] `proxiableUUID` consistente entre versiones
- [ ] Storage layout append-only (sin reordenamiento de variables)
- [ ] Multi-sig propuesto en Gnosis Safe con timelock ≥ 24h
- [ ] TVL cap activo al arrancar Ring 1
- [ ] Comunicacion a usuarios durante timelock

---

## Rollback Plan Obligatorio

Todo deploy debe tener un rollback plan definido ANTES de ejecutar. Formato minimo:

```
Deploy: [descripcion breve]
Responsable: [quien ejecuta el rollback]
Condicion de rollback: [metrica / symptom que lo dispara]
Comando/accion: [paso a paso exacto]
Tiempo estimado: [segundos/minutos]
```

Ejemplo para worker:

```
Deploy: worker v1.4.0 — nueva logica de matchmaking
Responsable: Chris
Condicion: tasa de errores WS > 2% o /health devuelve != 200
Accion: actualizar WORKER_URL en Vercel env vars a worker-active URL; redeploy frontend
Tiempo: ~2 minutos
```

> Cross-ref: `redesign-skill` Q2 2026 § Rollback Plan (opciones A/B/C para UI), `ship` skill

---

## Material de referencia

El contenido de profundidad de este documento vive en [`references/anti-patrones.md`](references/anti-patrones.md): Anti-Patrones, GitHub Code Quality (Jul 2026, GA), Monorepo Turborepo — Deploy Selectivo, Related Skills.
