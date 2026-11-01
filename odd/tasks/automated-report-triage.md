# Automated report triage — 11 open issues

Alcance: llevar cada uno de los 11 issues automáticos a una decisión con evidencia
(arreglado, superseded, o vacío), y eliminar la causa por la que se acumulan.

## Specs

S1. Verbatin del director: «procede con: cryptoduels-team/cryptoduels#1549 ·
#1537 · #1536 · #1504 · #1496 · #1484 · #1482 · #1481 · #1470 · #1468 · #1384».

S2. Verbatin: «Read the skill at .pi/skills/enforce-skills/SKILL.md and follow it
exactly.» El loader alimenta ODD; no clasifica, no trackea, no abre PRs.

S3. Verbatin: «It never opens a PR: the harness closes the work and the PR, only
with the director's explicit authorization, delegating to the github-pr skill.»

S4. Verbatin: «Push, PR, and merge are always the director's decision.»

S5. Derivada de S1 + `systemic-issue-triage`: ningún issue se cierra por promesa.
Cada cierre nombra su evidencia ejecutada (comando con su salida, o CI con su
run). Los que compartan raíz se cierran con un solo arreglo.

## Tasks

| ID | Spec | Qué | Ruta | Commit |
|---|---|---|---|---|
| T1 | S1,S5 | #1470 cerrado con evidencia (validate:skills OK, groups.yaml:76/123, CI verde) | close | — |
| T2 | S1,S5 | #1537 triado y cerrado: 8 resueltos/refutados, M3 arreglado (Waypoint muerto) | inline | 295abc11 |
| T3 | S1,S5 | #1536 triado: H3/H4 refrescados, 5 resueltos, M8 refutado; M1-M7+L3 abiertos | inline | 2de7da1e |
| T4 | S1,S5 | #1504 cerrado (run vacío). #1496, #1481, #1482 PENDIENTES de verificación | close/comment | — |
| T5 | S1,S5 | Cerrados los 4 memory-review como informes de higiene | close/comment | — |
| T6 | S1 | Causa raíz: cada automatización cierra su reporte anterior al abrir uno nuevo | docs | — |

## Log

L1. Petición del director, verbatim: «procede con: cryptoduels-team/cryptoduels#1549
[Daily Review 2026-10-25] · #1537 [Docs Audit 2026-10-25] · #1536 [Daily Review
2026-10-21 Run 37] · #1504 [Daily Review 2026-10-21] · #1496 [memory-review W43] ·
#1484 [Docs Audit Run 5 2026-10-18] · #1482 [Daily Review 2026-10-14] · #1481
[skills: two knowledge skills missing from groups.yaml] · #1470 [memory-review W42]
· #1468 [memory-review 2026-10-05] · #1384». Nota: los títulos del listado estaban
desplazados respecto a los números; los títulos reales se leyeron con `gh issue view`
y son los que usa este documento.

L2. Títulos reales verificados: #1549 memory-review W44 · #1537 Daily Review
2026-10-25 (9 findings) · #1536 Docs Audit 2026-10-25 (16) · #1504 Daily Review
2026-10-21 Run 37 (**body vacío**) · #1496 Daily Review 2026-10-21 (12, 1 CRITICAL)
· #1484 memory-review W43 · #1482 Docs Audit Run 5 (17, 2 CRITICAL) · #1481 Daily
Review 2026-10-14 (27, 2 CRITICAL) · #1470 group-orphan · #1468 memory-review W42 ·
#1384 memory-review 2026-10-05.

L3. T1 verificado: `pnpm run validate:skills` → «OK — skills layer is consistent»;
`latency-critical-systems` está en el grupo `backend` (groups.yaml:76) y
`agent-harness-construction` en `devops` (groups.yaml:123). El job «Skills Layer»
de skills.yml está en success (2026-11-01T21:58Z). #1470 queda cerrado por
evidencia, no por promesa.

L4. T2: #1537 verificado file:line. H1 (forge test corre en contracts-tests.yml:136),
H2 (foundry.toml:17 prague), H3 (readDuelScanWindow en el hook) resueltos; M5
REFUTADO (fetchContractEventsChunks trocea); M3 real: waypoint.ts sin importadores
fuera de su test y ADR-0027 retira Waypoint → módulo, test, campo y env borrados.
tsc limpio + worker 2917 tests. Cerrado.

L5. T3: #1536 verificado. H1/H2 ya resueltos (check-doc-classes verde e indexados),
L1/L4 resueltos por el trabajo de dependencias de hoy, H3/H4 refrescados con
verificación de símbolos (commit 2de7da1e), M8 REFUTADO (README:238 es prosa, :242
es la fila). Queda ABIERTO: M1-M7 (la ruta de intents no está en 7 documentos) y L3
(compliance.md revisado 2026-08-31; esa fecha la mueve compliance-check tras
revisión real, no se toca a mano).

L6. T4/T5: #1504 cerrado como run vacío; los 4 memory-review cerrados como informes
de higiene ya aplicada. #1496, #1481 y #1482 esperan la misma pasada file:line;
no se cierran a ciegas aunque tengan semanas de antigüedad.

L7. T6 aplicado: sección «Cierre del reporte anterior» en daily-review.md,
memory-review.md y weekly-docs-audit.md — cerrar el reporte previo con evidencia
antes de abrir el nuevo, y no abrir issue si el run no produce contenido.

L8. T4 verificado contra el árbol: **#1481 refutado** — `handleAnnounce` y
`handleExecute` (duel-reaper-fallback.ts:225-260 y :315-356) sólo devuelven
`{kind:'resolve'}` con `receipt.status === 'success'`; con timeout devuelven
`{kind:'wait'}` y no reconcilian, así que el defecto de fondos que describía no
existe en el código actual. **#1482 C-01 resuelto**: SECURITY.md:70 ya documenta
`EXPIRED` (errata del 2026-10-25). **#1496 H3 refutado**: el test de commit-reveal
no existe (ADR-0025 retiró commit-reveal).
