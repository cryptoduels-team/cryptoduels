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

> Verificado: 2026-04-02. Railway: magic domains, deploy-less horizontal scaling. Vercel: Sandboxes GA. Estrategias de deploy vigentes.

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
| **Canary** | Progresivo: 10% → 50% → 100% | Bajo | Cortar rollout | Media (routing) | Medio |
| **Blue-Green** | 2 entornos, switch de trafico | Bajo | Switch de vuelta | Media (doble infra) | Alto |
| **Rolling Releases** | Reemplazo progresivo (Vercel nativo) | Medio (version mixta) | Rollback nativo | Baja | Bajo |
| **Feature Flags** | Codigo deployado pero desactivado | Muy bajo | Desactivar flag | Baja | Bajo |
| **Preview** | URL por branch/PR | Nulo | No aplica | Nula (Vercel) | Gratis |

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

> Verificado: 2026-03-18 — Fuentes: vercel.com/docs, vercel.com/changelog (Rolling Releases nativo en Vercel 2026)
