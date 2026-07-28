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

> Verificado: 2026-07-28. Añadido: GitHub Code Quality GA (quality gates via rulesets, 2026-07-20), Agentic autofix for code scanning alerts (preview, 2026-07-10). Frontend (Vercel Rolling Releases + Skew Protection + Instant Rollback + `__vdpl` cookie + retention↔skew interplay) actualizado 2026-07-21.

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

#### Vercel Rolling Releases (nativo, GA 2026)

La forma recomendada de hacer canary en Vercel sin middleware custom. Divide el trafico a nivel de plataforma. Disponible en Pro y Enterprise.

**Modo Manual** (recomendado para CryptoDuels — el director valida antes de avanzar):

```bash
vercel deploy --prod                              # crea release candidate
vercel rolling-release start --dpl <url>          # arranca el rollout
vercel rolling-release fetch                      # check status + metricas
vercel rolling-release approve --dpl <url>        # avanza al siguiente stage
vercel rolling-release complete --dpl <url>       # promociona a 100%
vercel rolling-release abort --dpl <url>          # corta y vuelve a la base
```

**Config ejemplo (stages manuales):**

```bash
vercel rolling-release configure --cfg '{
  "enabled": true,
  "advancementType": "manual",
  "stages": [
    {"targetPercentage": 10},
    {"targetPercentage": 50},
    {"targetPercentage": 100}
  ]
}'
```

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

#### Instant Rollback (Vercel)

Vercel añade Instant Rollback como complemento a `vercel rollback` CLI: desde el dashboard de Deployments o via API, se puede revertir a cualquier deployment previo en segundos, sin necesidad de CLI. Esto es util para hotfixes rapidos donde el equipo no tiene acceso inmediato al CLI. [fuente: https://vercel.com/docs/instant-rollback]

**Ciclo completo de rollback en Vercel:**

| Metodo | Uso |
|---|---|
| `vercel rollback` (CLI) | Rollback programatico, scripts CI/CD |
| Dashboard → Deployments → Promote | Rollback manual rapido (equipo disponible) |
| API → `POST /v13/projects/:id/rollbacks` | Rollback via infra automation (Terraform, etc.) |

> Cross-ref: checklist pre-deploy incluye "Rollback plan: `vercel rollback` o Deployments → Promote to Production"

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

**Rollback:**

Si el nuevo worker falla, el flip es simplemente actualizar `WORKER_URL` de vuelta al service anterior. El service anterior sigue warm.

**Limitacion Railway con volumenes:** cuando hay un volumen montado, Railway previene multiples deployments activos simultaneos — habra downtime breve. Para el worker sin estado persistente en volumen esto no aplica.

**NEVER-PAUSE check pre-flip:** antes de redirigir trafico, verificar que el standby responde a `/health` Y que `/withdraw` endpoint es alcanzable (smoke test).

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

**Nunca** hacer upgrade en mainnet sin haber ejecutado el flujo completo en Saigon primero.

> Cross-ref: `uups-proxy-patterns`, `deploy-ronin`, `gnosis-safe-multisig`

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
- [ ] Alertas de Sentry activas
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

## Anti-Patrones

| No hagas | Haz |
|---|---|
| Upgrade UUPS en mainnet sin Saigon first | Ring 0 completo en Saigon → Ring 1 mainnet |
| Feature flag que bloquea withdraw/cancel | NEVER-PAUSE invariant — esos paths siempre disponibles |
| Rolling Release sin Skew Protection | Activar Skew Protection siempre — un usuario puede cargar HTML v1 y golpear API v2 |
| Skew Protection sin considerar retention policy | Retention policy limita max age de skew — configurar ambos coherentes |
| TVL cap = 0 tras deploy de contrato | Incrementar TVL cap progresivamente; mantenerlo activo durante Ring 1 |
| Blue-green flip sin smoke test | Verificar healthcheck Y withdraw alcanzable antes de flip |
| Multi-sig con 1 sola firma en mainnet | Minimo 2/3 firmas para upgrade UUPS |
| Feature flags que nunca se limpian | Ticket de limpieza creado al mismo tiempo que el flag |
| Deploy viernes a las 6pm | Deploy en horario laboral con equipo (aunque sea 1) disponible |
| Rollback manual (revert codigo + redeploy) | Usar rollback de plataforma — instantaneo, inmutable |

---

## GitHub Code Quality (Jul 2026, GA)

GitHub Code Quality is now generally available as of 2026-07-20. It enforces quality gates via repository rulesets, blocking merges/deploys that don't meet defined thresholds. Applicable to CryptoDuels deployment gate in CI/CD.

**Key features aplicables al deploy flow:**
- Quality gates via rulesets — bloquea merge/deploy si no pasa los thresholds definidos
- Organization-level targeting — aplicar reglas a repositorios especificos
- License estimate in public preview — estimar costos de licencias necesarias

**Integrar con deploy strategy:**
- Configurar ruleset que requiera Code Quality check passing — esto se convierte en el gate de Ring 2 antes de producción
- Combinar con Native Deployment Checks de Vercel para duplificar validacion lint+typecheck a dos niveles (GitHub + Vercel)
- Agentic autofix (preview Jul 10) — GitHub puede auto-arreglar code scanning alerts, reduciendo la friccion de fixes post-review

> Cross-ref: `github-actions-templates` para configurar los workflows, `deploy-to-vercel` para Native Deployment Checks

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD workflows | `github-actions-templates` |
| Monitoring post-deploy (Sentry, Speed Insights) | `monitoring-observability` |
| Performance testing antes de deploy | `performance-load-testing` |
| Resilencia post-deploy (circuit breaker, retry) | `resilience-patterns` |
| Secrets de Vercel/Railway por entorno | `secrets-management` |
| Deploy del worker en Railway | `railway-general-knowledge` |
| Monorepo Turborepo — build pipelines | `turborepo-monorepo` |
| Deploy de contratos Ronin (Saigon/mainnet) | `deploy-ronin` |
| UUPS proxy patterns y storage layout | `uups-proxy-patterns` |
| Multi-sig Gnosis Safe para upgrades | `gnosis-safe-multisig` |
| Rollback plan UI/UX | `redesign-skill` |

> Verificado: 2026-05-15 — Fuentes: docs.railway.com/deployments, vercel.com/docs/rolling-releases, vercel.com/docs/skew-protection, docs.openzeppelin.com/contracts-stylus/uups-proxy, docs.skymavis.com/ronin/smart-contracts/reference/guidelines, zealynx.io/blogs/upgrade-patterns-security, octopus.com/devops/software-deployments/canary-deployment, getunleash.io/blog/canary-release-vs-progressive-delivery, launchdarkly.com/guides/progressive-delivery
