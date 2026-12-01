# Sprint journal — enterprise-review PR #1806 (fix/matchmaking-double-button-regression)

**Fecha:** 2026-12-01 · **Base:** origin/main 266d7c534 · **HEAD:** 73e0b3ce · **11 commits**

review-metrics: rounds={3+JD2R} findings={2/3/5/16} escapes={0}

## Qué se revisó

PR #1806: el fix del emparejamiento (recibo outranks la lectura/ventana de gracia S5) + RPC con respaldo + 3 cosméticos (version/commit, warn en prerender, comentario multicall) — 16 archivos, 3 paths críticos (wallet/, turbo.json). Clasificación: SUBSTANTIAL (R0+R1+R2+R3+R4-K + judgment-day obligatorio por wallet/**).

## Cómo se abordó

- **R0 pre-flight:** evidencia del autor completa (TDD RED, break-by-hand), Semgrep OSS 0/0, audit 0, workflows N/A, codegraph radio 502 tests — SUBSTANTIAL confirmado.
- **R1 Discovery (THOROUGH, 6 agentes):** 21 hallazgos crudos → 11 dedupe. El refuter CONFIRMED el único HIGH (recoveryPending latch) y degradó otro (CFG-1d ciega). diagnosed: los tests de forma con `expect.anything()` no pinneaban nada — el autor (yo) había racionalizado 'pinned by viem upstream'.
- **R2 Hardening (STANDARD):** el fix del latch inicial tenía UNA raza residual (settle→parse) que el test-a cuántas failed — el break-by-hand honesto reveló que el pin pasaba por un driver accidental; se rediseñó como scheduled refetch + recovery gate. WalletErrorBoundary con CERO consumidores (JD tribunal) detectada: un typo de env OPCIONAL tumbaría el site.
- **R3 Polish + senior gate:** PASS (9 preguntas). Structural sharing de TanStack VERIFICADO EN FUENTE (replaceEqualDeep compara BigInt con === sin JSON) — contradice la skill `tanstack-query` (claim stale de wevm/wagmi #4233).
- **Judgment-day (obligatorio por wallet/**):** 2 jueces ciegos confirmaron por separado 2 BLOCKER: (1) recoveryPending latch en la clase changed-but-inactive — el jugador varado con USDC en escrow; (2) blast radius del typo en env OPCIONAL con un CTA dead-end que re-entra en el mismo error. Fix round 1 (jd-fix-agent) + re-judgment: AMBOS jueces verified root, raw-freshness gate_SOUND verificado por análisis TanStack (notifyManager macrotask, refetch() nunca rejects). **JUDGMENT: APPROVED.**
- **R4-K:** ledger 16 filas (14 verificadas con gate visto fallar/RED observado) + knowledge factory: 6 flags knowledge-gap dedupe → KG-A (stale BigInt/sharing de la skill corregido en fuente), KG-C (scheduling supuesto documento como decision record), KG-F (lifecycle map del stamp), KG-B (validación deploy-time abierta para el PR siguiente), KG-D/E cerrados.

## Qué se arregló (antes → después)

1. **El latch del jugador con fondos:** recoveryPending latched true forever cuando el read de recuperación traía datos cambiados pero NO activos (struct expirado, zeros post-reaper). El jugador en "Buscando" con USDC en escrow y escape solo manual. 2 jueces ciegos lo confirmaron independientemente. Rediseño: release incondicional `.finally()` + raw-freshness gate (`entryRaw === entryRawAtCommit`) que retiene el bounce el render del settle-live. RED observado (LM.S5-recovery-inactive colgaba pre-fix).
2. **El sitio entero caído por un typo:** un env OPCIONAL (`NEXT_PUBLIC_SAIGON_RPC_FALLBACK_URLS`) con un endpoint malformado hacía throw en config build y tiraba TODAS las rutas interactivas detrás de un CTA que re-entraba en el mismo error (loop). Fail-soft: drop+warn (el primario sigue), botón de reload real en el boundary, pinneado.
3. **El pin que no podía fallar:** CFG-1d/1e pasaban verde ante CUALQUIER edición del wiring del fallback (expect.anything()). Ahora funcionales en el seam del wire: primario 400 → fallback responde; se pinnea la URL que respondió.
4. **Race settle→parse:** el bounce podía ganar la carrera contra el parse (un render intermedio con datos vivos no parseados). Rediseño: cláusula raw-freshness (entryRaw === entryRawAtCommit) — validada por AMBOS jueces como sound (TanStack notifyManager macrotask, refetch() nunca rejects).
5. **El claim stale de la skill:** tanstack-query decía que BigInt rompe structural sharing — FALSO en query-core 5.107.1. Corregido en la skill (KG-A): la convención USDC-string queda por serialización de borde (wire), no por structural sharing.

## Cómo se verificó

- Suites: **web 2 661** · **worker 3 109** (4 skips) · **shared 13** (500 del paquete) — todas verdes.
- Gates: lint 0 (biome, 1 884 archivos) · tsc 0 (2 compiladores) · test-hygiene 0 · comment-budget rc=0 (re-baselines con {max,why}) · Semgrep OSS 0 · pnpm audit 0 · `node scripts/check-comments.mjs` rc=0.
- Break-by-hand ejecutado en AMBOS lados del fix principal (predicate y stamp), RED/GREEN en cada gate nuevo (CFG-1d, CFG-3b, WEB.5, UQW.8/9/10, LM.S5-recovery-inactive, EV.12).
- Judgment-day: 2 jueces ciegos, 2 rondas, JUDGMENT: APPROVED.

## Decisiones con trade-off

1. **Ventana de gracia 30s (recibo outranks la lectura):** el recibo pruebe la entrada, la lectura rezagada no expulsa. Trade-off: un jugador real que firmó hace 30s con entrada ya liberada ve 30s extra de "Buscando" — boundado, con escape en el Cancel siempre vivo. Preferida: el coste de un falso bounce (buje re-sign + AlreadyQueued loop) excede el coste de un falso hold.
2. **Fail-soft en env opcional (drop+warn) vs fail-fast:** el typo en un env optativo no puede tumbar el sitio (JD-W-1806). Trade-off: la misconfiguración es menos visible (console.warn solo en navegador). Mitigación pendiente: validación deploy-time (KG-B, PR siguiente).
3. **Raw-freshness gate vs recoveryPending solo:** el gate depende de los supuestos de scheduling de TanStack (macrotask + no-reject). Trade-off: si una futuro upgrade cambia el notifyManager, el pin tripwire (converged test) lo caza en CI, no en producción.
4. **replaceEqualDeep // BigInt identity:** la convención USDC-string se mantiene por borde wire, NO por structural sharing; el raw-freshness gate usa identidad de datos BigInt que es correcta en query-core 5.107.1 y pineada por tripwire.

## Riesgos abiertos (no bloqueantes)

1. **KG-B** — la validación deploy-time del formato del env opcional: pendiente para el PR siguiente (el drop silencioso solo se ve en una consola de navegador).
2. **JSONL error de id** en el dispatch jd-fix-agent: los IDs de JD con dígito inicial tras 'JD-' no parsean en el shape del runtime (JD-[A-Z][A-Z0-9]*-\d+) — documentado en memoria para el próximo review.
3. **El seguro contra upgrades de TanStack** con scheduling síncrono: el raw-freshness gate pierde la mitad de su hold; el pin tripwire lo cazaría en CI.

## Próximos pasos

1. Push (11 commits) + reemplazo del PR body con la descarga del review completo.
2. Verificación de punta a punta con 2 wallets reales en Saigon (la única que los gates no sustituyen).
3. PR siguiente: `scripts/check-env-format.mjs` (KG-B).
