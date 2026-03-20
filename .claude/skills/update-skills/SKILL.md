---
name: update-skills
description: >-
  Actualizar skills existentes con informacion nueva de Context7 y web.
  Detecta drift de versiones, issues resueltos, y nuevas best practices.
  Acepta nombre exacto (/update-skills tanstack-query), keyword conceptual
  (/update-skills react -> busca todas las skills de React), o --all.
  Flags: --all, --check-only, --deep.
argument-hint: "[--all|--check-only|--deep] [nombre-o-keyword]"
trigger: "cuando necesites actualizar skills existentes con informacion nueva"
scope: root
auto_invoke:
  - "actualizar skill existente"
  - "detectar drift de versiones"
  - "sincronizar best practices"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/drift-detection.md` — load only when implementing or reviewing version drift detection logic
> - `references/merge-strategy.md` — load only when deciding how to merge new information into an existing skill
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Update Skills — Actualizador de Skills Existentes

Actualizar skills existentes detectando drift de versiones, issues resueltos y nuevas
best practices. Complementa a `/learn` (que crea skills nuevas).

## Metodologia (4 fases, 8 pasos)

### Fase 0: PLANIFICACION (obligatoria)

> Antes de diagnosticar, entender que motiva la actualizacion y que espera el usuario.

#### Step 0: Entrevista de alcance

1. **Entrar en plan mode** (usar `EnterPlanMode` tool)
2. Hacer las siguientes preguntas al usuario (adaptar segun contexto):

| # | Pregunta | Proposito |
|---|----------|-----------|
| 1 | **¿Que motiva esta actualizacion?** (ej: "subimos de version", "encontre un bug documentado mal", "la skill contradice lo que descubri") | Entender el *trigger* — enfoca la investigacion |
| 2 | **¿Que secciones necesitan atencion?** (ej: "solo versiones", "los anti-patrones estan desactualizados", "falta documentar X patron") | Acotar scope — evita reescrituras innecesarias |
| 3 | **¿Hay info concreta que ya tienes?** (changelog, link a release, gotcha descubierto, snippet de codigo) | Capturar conocimiento del usuario — no investigar lo que ya sabe |
| 4 | **¿Refresh rapido o overhaul profundo?** (equivale a normal vs `--deep`) | Calibrar profundidad |

3. Con las respuestas, sintetizar un **brief de actualizacion**
4. Presentar el brief al usuario y pedir confirmacion
5. **Salir de plan mode** (`ExitPlanMode`) y proceder a Fase A con el brief como guia

---

### Fase A: DIAGNOSTICO

#### Step 1: Parseo y seleccion

Parsear argumento y detectar flags: `--all`, `--check-only`, `--deep`.

**Modo A — Nombre exacto**: `/update-skills solidity-ronin`
- Match directo con `.claude/skills/<nombre>/SKILL.md`
- Si no existe → sugerir usar `/learn` en su lugar

**Modo B — Concepto/keyword**: `/update-skills ronin` o `/update-skills contracts`
- Buscar en CLAUDE.md todas las skills que matcheen el keyword
- Si matchea 2+ skills → presentar lista al usuario

**Modo C — Todas**: `/update-skills --all`
- Listar todas las skills ordenadas por volatilidad

#### Step 2: Analisis de la skill actual

Leer la skill completa y extraer metricas:

```
Read: .claude/skills/<nombre>/SKILL.md
Read: .claude/skills/<nombre>/references/*  (si existen)
```

Extraer:
- Lineas totales del SKILL.md
- Versiones mencionadas
- Secciones con contenido volatil ("Known Issues", "Upcoming", "Beta", "Experimental")
- Fecha de ultima modificacion: `git log -1 --format=%ci .claude/skills/<nombre>/SKILL.md`

#### Step 3: Score de frescura

Calcular un score 0-100 basado en:

| Factor | Penalizacion |
|--------|-------------|
| >90 dias sin modificar | -30 pts |
| >180 dias sin modificar | -50 pts (reemplaza -30) |
| Cada version con drift | -15 pts c/u |
| Secciones "Known Issues" sin verificar | -10 pts |
| Links rotos a GitHub issues | -5 pts c/u |

| Score | Estado | Accion |
|-------|--------|--------|
| 80-100 | Fresca | Solo verificar links |
| 50-79 | Envejeciendo | Investigar deltas |
| 0-49 | Obsoleta | Investigacion profunda |

Con `--check-only`: reportar score y detenerse. No modificar nada.

Para mas detalle, ver `references/drift-detection.md`.

---

### Fase B: INVESTIGACION DELTA

> Solo ejecutar si score < 80 (o `--deep` fuerza investigacion siempre).

#### Step 4: Documentacion oficial (Context7)

```
1. mcp__plugin_context7_context7__resolve-library-id
2. mcp__plugin_context7_context7__query-docs (enfocado en DELTAS)
   → Query A: "What's new in <libreria> since <version-en-skill>"
   → Query B: "Breaking changes <libreria> <version-actual>"
```

#### Step 5: Busqueda complementaria

```
WebSearch: "<libreria> changelog 2026"
WebSearch: "<libreria> new features <version-actual>"
```

**Quality Gate G2**: Si no hay deltas significativos → reportar "Skill al dia" y terminar.

---

### Fase C: MERGE Y VALIDACION

#### Step 6: Merge incremental

Principios de merge (detallados en `references/merge-strategy.md`):

- **Preservar estructura**: mantener las mismas secciones y headings. No reorganizar.
- **No borrar sin razon**: cada eliminacion con justificacion explicita.
- **Aditivo por defecto**: anadir info nueva, no reescribir lo existente.
- **Evergreen intocable**: no modificar conceptos core o principios.

**Quality Gate G3 — Limite 500 lineas**: Si > 500 tras merge, mover exceso a references/.

#### Step 7: Validar y reportar

**Reporte al usuario:**

```
Skill actualizada: .claude/skills/<nombre>/
  SKILL.md (XXX lineas, delta: +/-N)

Cambios:
- [+] Seccion "Known Issues": 2 resueltos, 1 nuevo
- [~] Version bumped: v5.88 → v5.90.19
- [+] Nuevo patron: <descripcion breve>

Fuentes:
- Context7: <libreria> (X queries)
- WebSearch: X resultados relevantes

Score de frescura: 45/100 → 92/100
```

---

## Flags

| Flag | Efecto |
|------|--------|
| `--all` | Procesar todas las skills |
| `--check-only` | Solo calcular score de frescura, no modificar nada |
| `--deep` | 3 Context7 + 4 WebSearch. Fuerza investigacion aunque score >= 80 |

## Quality Gates

| Gate | Punto | Criterio | Si falla |
|------|-------|----------|----------|
| G0 | Step 0 | Brief aprobado por usuario | Refinar preguntas o cancelar |
| G1 | Step 1 | Skill existe | Sugerir `/learn` |
| G2 | Steps 4-5 | Hay deltas significativos | Reportar "al dia", terminar |
| G3 | Step 6 | SKILL.md < 500 lineas post-merge | Mover exceso a references/ |

## References

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/drift-detection.md` | Patrones para detectar desactualizacion | Step 2-3, calcular score |
| `references/merge-strategy.md` | Como hacer merge sin romper estructura | Step 6, antes de editar |
