# Drift Detection — Patrones para Detectar Desactualizacion

## Fuentes de drift

> Una skill puede estar desactualizada sin que cambie ninguna version: el
> **metodo** cambia antes que el numero. Estas fuentes cubren los cinco ejes
> que persigue la automatizacion (`.pi/automations/update-skills-<grupo>.md`):
> concepto/metodo, API/version, amenazas, ecosistema y evidencia. La tabla de
> "Umbrales de accion" al final de este archivo dimensiona CUANTO investigar;
> los ejes deciden QUE se busca. Un cambio de metodo (eje 1) fuerza
> investigacion profunda aunque el bump sea patch.

### 1. Version drift (package.json vs SKILL.md)
Extraer versiones del SKILL.md con regex:
- `v\d+\.\d+(\.\d+)?` — formato v5.90
- `@\d+\.\d+(\.\d+)?` — formato @5.90
- `\d+\.\d+\.\d+` — formato 5.90.19

Comparar contra `package.json` (dependencies + devDependencies).
Solo considerar drift si la libreria esta instalada en el proyecto.

### 2. Temporal drift (fecha de ultima modificacion)
```bash
git log -1 --format=%ci .pi/skills/<nombre>/SKILL.md
```
- < 120 dias: fresca
- 120-180 dias: envejeciendo
- > 180 dias: obsoleta

### 3. Content drift (secciones volatiles)
Buscar headings que indican contenido volatil:
- "Known Issues", "Bugs conocidos"
- "Upcoming", "Roadmap", "Proximos cambios"
- "Beta", "Experimental", "Unstable"
- "Workaround" (puede estar resuelto)
- "TODO", "FIXME"

### 4. Link drift (GitHub issues)
Extraer URLs de GitHub issues del SKILL.md:
- `github.com/.+/issues/\d+`
- Verificar si siguen abiertos (no es automatico, requiere investigacion manual)

## Calculo del score

```
score = 100

# Temporal drift (igual para todas las skills)
score -= temporal_penalty        # -30 (>120 dias) o -50 (>180 dias)

# Version drift (peso por tipo de semver)
score -= version_drift * semver_weight   # major=3, minor=2, patch=1 (por version desactualizada)

# Content drift
score -= volatile_sections * 10  # -10 por seccion sin verificar

# Link drift
score -= broken_links * 5        # -5 por link roto

# Library type modifier (ajusta sensibilidad del score)
# Frameworks (Next.js, React) cambian rapido → penalty x1.5
# Utilities (gsap, ioredis) cambian lento → penalty x1.0
# Contracts (Solidity, OZ) cambian muy lento → penalty x0.7
score = apply_library_type_modifier(score)

score = max(0, score)
```

### Semantic version weight

| Tipo de bump | Peso | Razon |
|--------------|------|-------|
| Major (5.x → 6.x) | 3 | Breaking changes garantizados — investigacion profunda obligatoria |
| Minor (5.90 → 5.91) | 2 | Nuevas features, posible deprecations — investigacion media |
| Patch (5.90.19 → 5.90.20) | 1 | Bug fixes, sin nuevas features — verificar links basta |

### Library type modifier

| Tipo | Multiplicador | Ejemplos |
|------|---------------|----------|
| Framework | x1.5 | Next.js, React, Wagmi, Viem |
| Utility | x1.0 | gsap, ioredis, zod, sileo |
| Contract | x0.7 | OpenZeppelin, Solidity libs, VRF |
| Meta-skill | x0.5 | clean-code, testing-patterns (conceptos estables) |

## Umbrales de accion

| Score | Nivel de investigacion |
|-------|----------------------|
| 80-100 | Minimo: verificar links, confirmar versiones |
| 50-79 | Medio: 1-2 docs oficiales + 2 WebSearch |
| 0-49 | Profundo: 3 docs oficiales + 4 WebSearch (equivale a --deep) |

Cualquier senal del eje 1 (concepto/metodo) sube el nivel a Profundo sin
importar el score de version: un procedimiento obsoleto con la version correcta
ensena el camino equivocado con apariencia de vigencia.
