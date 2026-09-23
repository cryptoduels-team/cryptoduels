# Formato del Brief (Paso 5)

Referencia para `enforce-skills/SKILL.md` Paso 5. Formato exacto que debe imprimir el Brief antes de pedir confirmacion al director.

```markdown
## Skills Brief — [titulo corto]

### Skills detectadas (N total)

**Core (leidas):**
| # | Skill | Razon del match |
|---|-------|-----------------|
| 1 | skill-id | trigger: "keyword" / archivo: path |

**Soporte (deep-read pendiente):**
| # | Skill | Regla clave | Cuando leer |
|---|-------|-------------|-------------|
| 5 | skill-id | "Siempre usar X" | Al editar contracts/ |

### Reglas obligatorias
1. **[skill-id]** Regla concreta extraida de la lectura...
2. **[skill-id]** Regla concreta...

### Anti-patrones
1. **[skill-id]** NO hacer X porque Y

### Contexto Engram
- [topic-key] — resumen de 1 linea del contenido encontrado
- (o "Sin contexto previo relevante")

### SDD Status
- Artifacts existentes: (listar o "ninguno — se crearan en Paso 8")

### Clarify gate
- `clarify: needed` — (SUSTANCIAL siempre; MODERADO si se marca aqui. Razon: terminos fuzzy / decisiones sin resolver / edge cases / CONTEXT.md ausente)
- `clarify: skip` — (TRIVIAL siempre; MODERADO si specs claras y dominio establecido)
```

## Filtro senior antes de presentar (gate obligatorio)

```
[SENIOR] Filtro de PLAN — subconjunto PLAN de la lista canonica del filtro senior (preguntas 1, 3, 7; fuente unica en enterprise-review/SKILL.md Paso 3.3). Valida el ENFOQUE, no el codigo:
  - P1 ¿El enfoque es el minimo necesario (sin over-engineering, sin atajos)?: ✓
  - P3 ¿Las capas estan separadas en el diseño propuesto?: ✓
  - P7 ¿La complejidad y los trade-offs estan justificados por el dominio?: ✓
  - Si algun punto falla → replantear ANTES de mostrar el brief
```

Si pasa el filtro, mostrar al director. Si no, replantear y volver a aplicarlo.
