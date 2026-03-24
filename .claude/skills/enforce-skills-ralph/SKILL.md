---
name: enforce-skills-ralph
description: >-
  enforce-skills + ralph-loop al final. Implementa con skills relevantes
  cargadas, luego itera tests hasta que pasen.
  Usar como /enforce-skills-ralph <descripcion de tarea>.
trigger: "cuando necesites implementar con skills + verificar que tests pasen"
scope: root
disable-model-invocation: true
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

# Enforce Skills + Ralph Loop

## Que hace

Dos fases secuenciales:

1. **Fase 1 — enforce-skills**: Ejecuta el workflow completo de `/enforce-skills` con los argumentos proporcionados (cargar AGENTS.md, detectar skills relevantes, leerlas, compilar brief, implementar via SDD).
2. **Fase 2 — Ralph Loop**: Despues de que la implementacion termine, ejecuta un ciclo de tests hasta que pasen.

## Fase 1: enforce-skills

Primero ejecuta `/enforce-skills` con los argumentos proporcionados:

```
/enforce-skills $ARGUMENTS
```

Sigue el workflow completo de enforce-skills: parsear tarea, match contra indice de AGENTS.md, clasificar skills en tiers, leer skills Core, compilar brief, confirmar con usuario, deep-read durante implementacion, y evolve si hay gaps.

**No continuar a Fase 2 hasta que la implementacion este completa.**

## Fase 2: Ralph Loop (test iteration)

Cuando la implementacion termine, ejecutar el ciclo de tests:

### Paso 1: Detectar workspaces modificados

Revisar que archivos se crearon/modificaron durante la Fase 1. Clasificar por workspace:

| Workspace | Path pattern |
|-----------|-------------|
| contracts | `contracts/**` |
| web | `apps/web/**` |
| worker | `apps/worker/**` |

### Paso 2: Ejecutar tests por workspace

Para cada workspace modificado, ejecutar el comando correspondiente:

| Workspace | Comando de test |
|-----------|----------------|
| contracts | `cd contracts && npx hardhat test` |
| web | `cd apps/web && pnpm run type-check` |
| worker | `cd apps/worker && npx vitest run` |

Ejecutar los tests desde la raiz del proyecto usando paths absolutos o `cd`.

### Paso 3: Evaluar resultados

- **Todos pasan** -> Anunciar exito y listar archivos modificados. Fin.
- **Alguno falla** -> Continuar al Paso 4.

### Paso 4: Fix & Re-run (ralph-loop)

1. Analizar el output del test que fallo
2. Identificar la causa raiz del fallo
3. Aplicar el fix (respetando las skills cargadas en Fase 1)
4. Re-ejecutar SOLO los tests que fallaron
5. Volver al Paso 3

### Paso 5: Limite de iteraciones

- **Maximo 5 iteraciones** del loop (Paso 3-4)
- Si despues de 5 iteraciones aun hay fallos:
  - Listar los tests que siguen fallando
  - Mostrar el ultimo error de cada uno
  - Informar al usuario que se alcanzo el limite
  - Sugerir investigacion manual

## Formato de anuncio final

```markdown
## Ralph Loop — Resultado

**Iteraciones**: N/5
**Workspaces testeados**: [lista]
**Estado**: PASS / FAIL (con detalle)

### Archivos modificados
- path/to/file1
- path/to/file2

### Tests corregidos durante el loop (si aplica)
- Descripcion breve del fix 1
- Descripcion breve del fix 2
```

## Reglas

- **NUNCA saltar la Fase 1** — los tests se ejecutan DESPUES de implementar con skills
- **NUNCA usar npm** — siempre pnpm para comandos de apps/web
- **Si un fix rompe otro test**, contar como nueva iteracion
- **Los fixes respetan las skills** — no aplicar fixes que violen reglas cargadas en el brief
- **Si el test falla por dependencia externa** (red, servicio caido), no contar como iteracion
