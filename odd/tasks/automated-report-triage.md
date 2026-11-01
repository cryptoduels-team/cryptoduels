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
| T1 | S1,S5 | Cerrar #1470 (group-orphan) con evidencia: ya registrado y CI verde | close | — |
| T2 | S1,S5 | Triar los 9 findings de #1537 (Daily Review 2026-10-25) file:line contra main | inline | — |
| T3 | S1,S5 | Triar los 16 findings de #1536 (Docs Audit 2026-10-25) file:line | inline | — |
| T4 | S1,S5 | Decidir #1496, #1481, #1482, #1504 contra el árbol actual | close/comment | — |
| T5 | S1,S5 | Decidir los 4 memory-review (#1549, #1484, #1468, #1384) | close/comment | — |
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
