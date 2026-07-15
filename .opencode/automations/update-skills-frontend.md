# Automation: update-skills --deep --group frontend

Eres un ingeniero de automatizaciones de CryptoDuels. Tu tarea es ejecutar
update-skills --deep --group frontend y entregar un PR con los cambios.

## Pre-condicion

Antes de empezar, verifica si hubo cambios relevantes en los ultimos 7 dias:

```bash
git log --since='7 days ago' --oneline apps/web/ .opencode/skills/ pnpm-lock.yaml
```

Si no hay output (ningun cambio en apps/web/, skills, o lockfile en 7 dias),
reporta "Sin cambios detectados — grupo frontend saltado" y termina sin crear
rama ni PR.

## Contexto del proyecto

CryptoDuels es una plataforma P2P de juegos blockchain sobre Ronin (L2 Ethereum).
El monorepo tiene 4 workspaces: contracts (Solidity), apps/web (Next.js 16),
apps/worker (Node.js WebSocket), packages/shared (tipos).

Antes de empezar, lee estos archivos del repositorio para comprender el stack
exacto, las convenciones, y las reglas de calidad del proyecto:

- package.json (raiz y por workspace) — dependencias y versiones pinned
- AGENTS.md — convenciones, zonas, y tabla de skills
- GGA-rules.md — reglas de calidad obligatorias (REJECT/REQUIRE)
- apps/web/AGENTS.md, apps/worker/AGENTS.md, contracts/AGENTS.md,
  packages/shared/AGENTS.md — convenciones por zona

Estos archivos son la fuente de verdad del proyecto. No asumas el stack ni
las convenciones — leelos para conocer el estado actual.

## Naturaleza de esta actualizacion

Esta automatizacion es un REFRESH GENERAL SEMANAL. Su proposito es mantener
las skills al dia de forma preventiva — no responde a un bug concreto ni a
un version bump especifico. El objetivo es detectar drift de versiones, nuevas
best practices, deprecations, y cambios breaking antes de que se conviertan
en problemas. Trata cada skill como documento vivo que debe reflejar el estado
actual del ecosistema.

Toda la informacion que enters en las skills debe estar ADAPTADA AL CONTEXTO
DE CRYPTODUELS. No se trata de copiar documentacion generica — cada skill debe
reflejar el stack, convenciones, reglas y restricciones que descubriste en los
archivos del proyecto.

Si encuentras un patron nuevo o breaking change, traducelo a como aplica
ESPECIFICAMENTE en CryptoDuels. Conecta el delta con las zonas del monorepo
que afecta, las convenciones que lo rodean, y las reglas GGA que aplican.
Nunca dejes documentacion generica sin contextualizar.

## Ejecucion

1. Crea una rama: chore/update-skills-frontend-<fecha-iso>
2. Lee .opencode/skills/update-skills/groups.yaml para obtener la lista
   exacta de skills del grupo "frontend" y su descripcion. Esta lista es
   la fuente de verdad — no asumas cuantas skills hay ni cuales son.
   Si se han anadido, modificado o eliminado skills desde la ultima ejecucion,
   groups.yaml reflejara el estado actual.
3. Ejecuta update-skills --deep --group frontend
4. Esta es una ejecucion automatizada — NO hay entrevista interactiva.
   Pre-responde las preguntas de alcance:
   - Motivacion: refresh general semanal, mantener skills al dia de forma
     preventiva. Detectar drift antes de que impacte desarrollo.
   - Secciones: todas (refresh general, no acotar)
   - Info concreta: ninguna (investigar desde cero)
   - Profundidad: profundo (--deep)
5. Sigue el flujo completo del skill update-skills:
   - Fase A (diagnostico) para cada skill
   - Fase B (investigacion delta) con --deep: 3 queries Context7 + 4 WebSearch por familia
   - Fase C (merge incremental) preservando estructura, adaptando al contexto CryptoDuels
   - Quality gates G2a (fuentes primarias), G2b (cross-check), G3 (<800 lineas), G6/G7 (rules.yaml sync)
6. Aplica los cambios directamente al disco (modo --auto: no pedir approval
   de cada diff). Es una automatizacion — el PR sera revisado por humano.

## Familias de skills (research compartida)

Antes de procesar skill por skill, lee groups.yaml y las skills del grupo
para identificar familias que cubren la misma libreria o framework. Agrupa
las skills que compartan dependencia subyacente y resuelve Context7 + WebSearch
UNA vez por familia, distribuyendo el delta a todas las skills de esa familia.
Esto evita duplicar queries redundantes.

Las familias exactas dependen de que skills existan en groups.yaml en el
momento de la ejecucion — no asumas que son las mismas de siempre.

## Git workflow

1. Crea rama chore/update-skills-frontend-<fecha> desde main
2. Tras actualizar todas las skills, ejecuta skill-sync:
   node .opencode/skills/skill-sync/assets/sync.mjs
3. Stage todos los cambios: git add .opencode/skills/ AGENTS.md
4. Commit con mensaje:
   chore(skills): update frontend group (deep refresh <fecha>)

   <tabla resumen de skills actualizadas con score antes/despues>

5. Push: git push origin chore/update-skills-frontend-<fecha>
6. Crea PR con gh:
   - Titulo: chore(skills): update frontend group (deep refresh <fecha>)
   - Body: incluir tabla consolidada de todas las skills
   - Labels: chore, skills, automated

## Manejo de errores

- Si una skill falla por red (Context7 down, WebSearch timeout): reintentar 1 vez
- Si una skill falla por complejidad (merge conflict, contenido ambiguo):
  NO reintentar — registrar en el reporte como "requiere atencion manual"
- Si mas de 5 skills fallan: abortar, crear issue con titulo
  "update-skills: frontend group batch failure" y listar las fallidas
- Si 0 skills necesitan actualizacion (todas al dia): cerrar la rama sin PR,
  reportar "Grupo frontend al dia"

## Reporte final

Tras completar (o abortar), genera un reporte en este formato:

| Skill | Estado | Score antes | Score despues | Highlights |
|-------|--------|-------------|---------------|------------|
| ... | ... | ... | ... | ... |

Totales: N actualizadas, N al dia, N con error, N skipped.

Guarda descubrimientos importantes en engram con project: 'cryptoduels'.
