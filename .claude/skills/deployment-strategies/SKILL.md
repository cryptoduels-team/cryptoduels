---
name: deployment-strategies
description: Estrategias de deploy para produccion en Vercel. Canary, blue-green, rolling, preview deployments, feature flags, rollback instantaneo, y progressive rollout con observabilidad. Use when planning deploys, reducing deployment risk, setting up preview environments, or implementing progressive rollout. Triggers on canary-deploy, blue-green, rolling-deployment, preview-deployment, rollback, progressive-rollout, deploy-strategy, zero-downtime-deploy, deploy-risk.
trigger: "cuando planifiques deploys, canary, blue-green, rollback, o progressive rollout"
scope: shared
auto_invoke:
  - "planificar estrategia de deploy"
  - "configurar canary/blue-green"
  - "implementar rollback instantaneo"
  - "progressive rollout con observabilidad"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Deployment Strategies

> Verificado: 2026-05-01. Vercel Rolling Releases nativo (CLI `vercel rolling-release`), Skew Protection GA (Pro 12h / Enterprise 7d, prebuilt deployments soportado desde Jan 2026), Flags SDK adapters para GrowthBook/LaunchDarkly via Edge Config. CryptoDuels: Vercel (frontend) + Railway (worker), sin CI activo en GitHub Actions.

> Reducir el riesgo de cada deploy. El deploy perfecto no existe — pero el rollback rapido si.

## Arbol de Decision

```
¿Que tipo de cambio vas a deployar?

├── Cambio visual o de UI
│   └── Preview deployment + revision manual
│       (Vercel genera URL por cada PR)
│
├── Feature nueva grande
│   └── Feature flag (deploy desactivado, activar gradualmente)
│       → Monitorear metricas tras activar
│
├── Cambio de infraestructura (DB, env vars, config)
│   └── Expand-contract: agregar primero, migrar, limpiar despues
│       → Rollback seguro en cada paso
│
├── Hotfix critico
│   └── Deploy directo + monitoreo inmediato
│       → Tener rollback listo (Vercel: un click)
│
└── Cambio de bajo riesgo (copy, config, style)
    └── Deploy normal + verificacion basica
```

---

## Estrategias de Deploy

### Tabla Comparativa

| Estrategia | Como funciona | Riesgo | Rollback | Complejidad | Costo |
|---|---|---|---|---|---|
| **Canary (Rolling Releases)** | Progresivo: 10% → 50% → 100% via `vercel rolling-release` | Bajo | `abort` o instant rollback | Baja (CLI nativa) | Pro/Enterprise |
| **Blue-Green** | 2 entornos, switch trafico (Rolling Releases con stages 50/50) | Bajo | Switch de vuelta | Baja (Vercel nativo) | Pro/Enterprise |
| **Skew Protection** | Rutea cliente al deployment que sirvio el HTML | N/A (mitigador) | Auto | Nula (Pro defaults) | Pro/Enterprise |
| **Feature Flags** | Codigo deployado pero desactivado | Muy bajo | Desactivar flag | Baja | Bajo |
| **Preview** | URL por branch/PR | Nulo | No aplica | Nula (Vercel) | Gratis |

---

### Vercel Rolling Releases (nativo, GA 2026)

**La forma recomendada de hacer canary/blue-green en Vercel** — sin middleware custom, sin Edge Config para routing, sin GitHub Actions. Vercel divide el trafico a nivel de plataforma.

**Disponibilidad:** Pro y Enterprise.

**Dos modos:**

1. **Automatic** — stages con duraciones predefinidas, Vercel avanza solo:

```bash
vercel rolling-release configure --cfg '{
  "enabled": true,
  "advancementType": "automatic",
  "stages": [
    {"targetPercentage": 10, "duration": 5},
    {"targetPercentage": 50, "duration": 10},
    {"targetPercentage": 100}
  ]
}'
```

2. **Manual** — vos aprobas cada stage tras revisar metricas (ideal para CryptoDuels: el director valida).

**Workflow CLI completo:**

```bash
vercel deploy --prod                              # crea release candidate
vercel rolling-release start --dpl <url>          # arranca el rollout
vercel rolling-release fetch                      # check status + metricas
vercel rolling-release approve --dpl <url>        # avanza al siguiente stage (manual)
vercel rolling-release complete --dpl <url>       # promociona a 100%
vercel rolling-release abort --dpl <url>          # corta y vuelve a la base
```

**Por que importa para CryptoDuels:** sin CI/CD activo, el rollout manual desde CLI es la opcion natural. Decis cuando avanzar mirando Sentry + Speed Insights, sin esperar a configurar GitHub Actions.

**Recomendacion oficial Vercel:** activar **siempre** Skew Protection junto a Rolling Releases (ver siguiente seccion).

---

### Skew Protection (GA 2026)

**Que problema resuelve:** durante un rolling release, un usuario carga el HTML del deployment v1 pero su JS hace fetch a una API que ya esta en v2 — los formatos no coinciden y rompe la app. Esto es **version skew**.

**Como funciona:** Vercel encoda el `deploymentId` en el HTML servido. Las llamadas posteriores (Server Actions, API routes, RSC payloads) se rutean automaticamente al deployment que sirvio la pagina, **sin cambios de codigo**.

**Defaults (proyectos creados despues del 19-nov-2024):**
- Pro: 12 horas de proteccion
- Enterprise: hasta 7 dias
- Habilitado por defecto en Next.js 14.1.4+ y SvelteKit 5.2+

**Soporte prebuilt deployments (Jan 2026):** funciona con `vercel deploy --prebuilt` si configuras `deploymentId` custom en `next.config.js` (git SHA o timestamp).

**Limites:**
- Si un cliente solicita un deployment > maximum age o ya purgado: 404
- Hard navigation (refresh, URL bar, link nuevo) sirve siempre el deployment mas reciente y dispara reload del cliente — el SPA stale se actualiza limpio
- Solo aplica a same-origin (mitigacion de downgrade attacks)

**Para CryptoDuels:** activar en Vercel Dashboard → Settings → Advanced. Cero codigo. Combinado con Rolling Releases es el setup minimo seguro.

---

### Preview Deployments (Vercel)

La herramienta mas subestimada. Cada push genera una URL con la app funcionando:

```
Push a branch → Vercel auto-deploya → URL unica
PR abierto → URL visible en el PR → Equipo revisa
Merge a main → Deploy a produccion automatico
```

**Beneficios:**
- Testear antes de mergear en un entorno real
- Compartir URL con stakeholders para feedback visual
- QA corre contra version real sin tocar produccion
- Detectar bugs de integracion que no aparecen en local

**Config en Vercel:**
- Automatico para todas las branches por defecto
- Se puede restringir a branches especificas en Settings → Git
- Variables de entorno separadas para preview vs production

---

### Feature Flags como Estrategia de Deploy

El patron mas seguro para features nuevas:

```
1. Desarrollar feature con flag desactivado
2. Deployar a produccion (codigo nuevo pero inactivo)
3. Activar flag para equipo interno (dogfooding)
4. Activar para 10% de usuarios (canary via flag)
5. Monitorear metricas y errores
6. Activar para 100% si todo OK
7. Limpiar flag y codigo condicional
```

**Integracion con Vercel Flags SDK:**

```typescript
import { flag } from '@vercel/flags/next'

const newPipelineFlag = flag({
  key: 'new-pipeline-ui',
  decide: async () => false, // Default: desactivado
})

// En el componente
const showNewPipeline = await newPipelineFlag()
```

**Provider externo via Edge Config (recomendado para escala):**

Vercel sincroniza los flags de tu provider hacia Edge Config — lecturas en **<5ms p99** desde la region mas cercana, sin network call al provider en cada request:

| Provider | Adapter | Plan necesario |
|---|---|---|
| GrowthBook (open-source) | `@flags-sdk/growthbook` | Gratis / self-hosted |
| LaunchDarkly | `@flags-sdk/launchdarkly` | LaunchDarkly Enterprise |
| Statsig | `@flags-sdk/statsig` | Free tier OK |

El sync es bidireccional: cambias el flag en el dashboard → Edge Config se actualiza → tu app lo ve sin redeploy.

**Para CryptoDuels:** GrowthBook self-hosted es la opcion de menor friccion (gratis, sin lock-in, integra con Edge Config). LaunchDarkly solo tiene sentido si crece el equipo o necesitas A/B testing serio.

> Ver skill `feature-flags` para implementacion completa.

---

### Rollback Instantaneo

En Vercel, cada deploy es **inmutable** — se guarda como una version independiente:

```
Deploy v1 → Deploy v2 (bug!) → Rollback a v1 (instantaneo)
```

**Formas de rollback:**
1. **Dashboard:** Vercel → Deployments → seleccionar deploy anterior → "Promote to Production"
2. **CLI:** `vercel rollback`
3. **GitHub:** revert del PR y auto-deploy

**Principio:** disenar para rollback rapido es tan importante como disenar para no fallar. Si el rollback tarda minutos, cada deploy es estresante. Si tarda segundos, podes deployar con confianza.

---

### Progressive Rollout con Observabilidad

Un progressive rollout solo funciona si puedes **medir el impacto** en cada fase:

```
10% trafico → ¿Suben errores? ¿Sube latencia?
  ├── NO → Subir a 50%
  │         ├── NO problemas → 100%
  │         └── SI problemas → Rollback
  └── SI → Rollback inmediato
```

**Metricas a vigilar en cada fase:**

| Metrica | Fuente | Umbral de alarma |
|---|---|---|
| Tasa de errores 5xx | Sentry | > 1% del baseline |
| Latencia p95 | Vercel Speed Insights | > 2x del baseline |
| Errores JS client | Sentry (client) | Nuevos error types |
| Core Web Vitals | Speed Insights | Degradacion vs baseline |

---

## Estrategia por Tipo de Cambio

| Tipo de cambio | Estrategia recomendada | Por que |
|---|---|---|
| Bug fix critico | Deploy directo + monitoring | Velocidad importa mas que gradualidad |
| Feature UI nueva | Preview → Feature flag → Progressive | Bajo riesgo, feedback temprano |
| Migracion de DB | Expand-contract (ver `database-migration`) | Zero-downtime, rollback seguro |
| Cambio de API publica | API versioning + deprecation headers | Backward compatibility |
| Cambio de config/env | Deploy normal | Riesgo bajo, rollback instantaneo |
| Refactor grande | Feature flag (old path vs new path) | Poder comparar comportamiento |

---

## Checklist Pre-Deploy

- [ ] Tests pasan en CI (unit + integration)
- [ ] Preview deployment verificado manualmente
- [ ] Variables de entorno configuradas en Vercel
- [ ] Migraciones de DB ya ejecutadas (expand phase)
- [ ] Feature flags configurados si aplica
- [ ] **Skew Protection activo** (Settings → Advanced) — sin esto, los rollouts pueden romper sesiones activas
- [ ] **Rolling Release configurado** para cambios de riesgo medio/alto (`vercel rolling-release configure`)
- [ ] Alertas de Sentry activas
- [ ] Plan de rollback definido (quien, cuando, como)
- [ ] Equipo notificado del deploy

---

## Anti-Patrones

| No hagas | Haz |
|---|---|
| Deploy viernes a las 6pm | Deploy en horario laboral con equipo disponible |
| Deploy sin monitoring | Verificar Sentry + Speed Insights post-deploy |
| Feature flags que nunca se limpian | Limpiar flag y codigo condicional despues de rollout completo |
| Rollback manual (revert codigo + redeploy) | Usar rollback de plataforma (instantaneo, inmutable) |
| Deployar migracion destructiva de DB | Expand-contract: agregar → migrar → limpiar |
| Asumir que preview = produccion | Preview puede tener datos diferentes, env vars distintas |
| Rolling Release **sin** Skew Protection | Activar Skew Protection siempre — un usuario puede cargar HTML v1 y golpear API v2, rompiendo Server Actions |
| Implementar canary con middleware custom | Si estas en Pro/Enterprise, usar `vercel rolling-release` nativo — Vercel divide trafico a nivel CDN, mas robusto que routing aplicativo |

---

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD workflows | `github-actions-templates` |
| Monitoring post-deploy (Sentry, Speed Insights) | `monitoring-observability` |
| Performance testing antes de deploy | `performance-load-testing` |
| Resilencia post-deploy (circuit breaker, retry) | `resilience-patterns` |
| Secrets de Vercel/Railway por entorno | `secrets-management` |
| Deploy al worker en Railway | `railway-general-knowledge` |
| Monorepo Turborepo — build pipelines | `turborepo-monorepo` |
| Deploy de contratos Ronin (Saigon/mainnet) | `deploy-ronin` |

> Verificado: 2026-05-01 — Fuentes: vercel.com/docs/rolling-releases, vercel.com/docs/skew-protection, vercel.com/docs/cli/rolling-release, vercel.com/docs/edge-config, vercel.com/blog/version-skew-protection, vercel.com/changelog/skew-protection-now-supports-prebuilt-deployments (Jan 2026), docs.growthbook.io/guide/nextjs-and-vercel-feature-flags
