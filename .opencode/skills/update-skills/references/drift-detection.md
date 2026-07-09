# Drift Detection — Patrones para Detectar Desactualizacion

## Fuentes de drift

### 1. Version drift (package.json vs SKILL.md)
Extraer versiones del SKILL.md con regex:
- `v\d+\.\d+(\.\d+)?` — formato v5.90
- `@\d+\.\d+(\.\d+)?` — formato @5.90
- `\d+\.\d+\.\d+` — formato 5.90.19

Comparar contra `package.json` (dependencies + devDependencies).
Solo considerar drift si la libreria esta instalada en el proyecto.

### 2. Temporal drift (fecha de ultima modificacion)
```bash
git log -1 --format=%ci .opencode/skills/<nombre>/SKILL.md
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
score -= temporal_penalty        # -30 (>120 dias) o -50 (>180 dias)
score -= version_drift * 15      # -15 por cada version desactualizada
score -= volatile_sections * 10  # -10 por seccion sin verificar
score -= broken_links * 5        # -5 por link roto
score = max(0, score)
```

## Umbrales de accion

| Score | Nivel de investigacion |
|-------|----------------------|
| 80-100 | Minimo: verificar links, confirmar versiones |
| 50-79 | Medio: 1-2 Context7 + 2 WebSearch |
| 0-49 | Profundo: 3 Context7 + 4 WebSearch (equivale a --deep) |
