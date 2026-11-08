# Motion contract: one source of truth, 300 ms ceiling, reduced-motion variant

Feature: `motion-design-standards` · Branch: `feat/motion-contract` · Owner: director-authorized session.

## Specs

S1 — The contract is `design/HANDOFF-v2.md` §3.5, quoted verbatim:

```
| Uso | Duración | Curva |
| --- | --- | --- |
| Interacción (hover, press) | 120 ms | `ease-out` |
| Entrada de tarjetas/filas | 180 ms | `cubic-bezier(.2,.7,.3,1)` |
| Modales y hojas | 240 ms | `cubic-bezier(.2,.7,.3,1)` |
| Revelado de resultado | 420 ms | `cubic-bezier(.2,.8,.2,1)` |
```

with its two closing rules verbatim:

```
`prefers-reduced-motion`: solo opacidad, sin desplazamientos. Ninguna animación
mueve layout (protege CLS).
```

S2 — The user's exact bullet list, now normative:

- "Usa ease-out en lugar de ease-in para retroalimentación instantánea"
- "Mantén la mayoría de las animaciones de UI bajo 300 ms"
- "Usa curvas de easing personalizadas para interacciones más ágiles"
- "Haz que tus spinners de carga giren más rápido."

Therefore: no UI token above 300 ms except the 420 ms result reveal named in S1;
every easing is a custom cubic-bezier except the two S1 names (`ease-out` for
interaction, and the reveal curve); a loading loop must be faster than 1.5 s.

S3 — "Limítate a opacity y transform: Para garantizar una fluidez constante a 60 FPS
(intenta animar exclusivamente la opacidad y las transformaciones CSS, ya que se
procesan de forma mucho más eficiente."

S4 — "Cuidado con will-change: No utilices la propiedad CSS will-change a menos que
experimentes problemas reales de rendimiento, ya que puede generar un consumo
excesivo de memoria si se usa incorrectamente."

S5 — "Respeta las preferencias del usuario: Si el usuario activa configuraciones del
sistema como Reduce Motion (Reducir movimiento), respétalas desactivando o atenuando
las animaciones mediante media queries."

S6 — "Adopta la Web Animations API (WAAPI): Para animaciones complejas en JavaScript,
prefiere WAAPI en lugar de requestanimationframe o animaciones pesadas basadas en el
hilo principal."

S7 — "procede con todas las recomendaciones y fallos a resolver. Imagino que manda
design/HANDOFF-v2.md."

S8 — "Aplica mejores prácticas y estándares de la industria 2026"

## Tasks

| ID | Task | Specs | Route | Commit |
| --- | --- | --- | --- | --- |
| T1 | Motion tokens become the single contract (TS + CSS + parity/invariant tests); spring presets recalibrated under 300 ms | S1 S2 S8 | inline | `d3387b2f` |
| T2 | Games adopt the tokens; all infinite loops go linear; loading loops faster than 1.5 s | S2 S3 | inline | `474e5f50` |
| T3 | Duels, matchmaking, wallet, shared UI adopt the tokens | S2 | inline | `80081efa` |
| T4 | Game animations reveal the result without motion when Reduce Motion is on | S1 S5 | inline | `474e5f50` |
| T5 | Smooth scroll respects the preference and uses the native API instead of a rAF loop | S5 S6 | inline | `e9f8cee1` |
| T6 | `will-change` becomes conditional on an actually-running animation | S4 | inline | `80081efa` |
| T7 | The contract is written into `docs/product/CONVENTIONS.md`; stale motion claims in the skill corrected | S7 S8 | inline | `bbc3e18a` |
| T8 | Full gate `pnpm ci:local` green | — | inline | (evidence, not a commit) |

## Log

L1 (verbatim) — "Run the enforce-skills (v5.1.0) skill loader for the task: procede con
todas las recomendaciones y fallos a resolver. Imagino que manda design/HANDOFF-v2.md.
Eso sí, creo que procede lo de Mantén la mayoría de las animaciones de UI bajo 300 ms.
Aplica mejores prácticas y estándares de la industria 2026"

L2 — Prior turn's analysis (verbatim source material, now partly normative): the
De Cock / Kowalski guidance quoted in S2–S6, and the eight findings of that review.

L3 — Decisions taken from L1: (a) `design/HANDOFF-v2.md` §3.5 wins over
`motion-tokens.ts`'s 150/250/400/600 table; (b) the 300 ms ceiling applies to "most"
UI animation, so the 420 ms result reveal stays as the single documented exception;
(c) the deliberate 2026 decision that game animations ignore `prefers-reduced-motion`
is superseded: games keep the *information* (the result is still revealed) but drop
the *motion* for users who asked for it.

L5 — T8 gate: `pnpm ci:local` exit 0 (2m11s). type-check, lint, layers, web-tests, worker-tests, coverage, contracts, forge and subgraph PASS; slither SKIP (known, no local run). T9 was needed because the game worker reported every literal gone while seven files still carried them, two of them loops without `linear`; caught by grep after its "all green" report.
