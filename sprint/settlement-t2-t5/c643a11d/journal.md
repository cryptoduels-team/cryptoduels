# Sprint: Enterprise review PR #1745 — settlement T2-T4 + ELO engine

Date: 2026-11-22
Branch: feat/settlement-t2-t5
PR: #1745
Review metrics: rounds=3 findings=1/9/12/23 escapes=0
(refutados incluidos: 2 HIGH → 1 CONFIRMED / 1 REFUTED; los conteos por ronda
son post-dedupe y post-refutación: R1 22 fixes, R2 12, R3 11)

## Decisions made

- **Consenso sin 5º estado on-chain** (ChainEsport): el void por desacuerdo
  reutiliza la cancelación existente + ladder de expiración. Trade-off: menos
  superficie de contrato (sin margen EIP-170 — quedan 949 bytes) a cambio de
  confiar en la ladder ya auditada.
- **replayHash server-authoritative** (hallazgo del propio T4): el resolver
  persiste el hash en `setPendingDrawSeed` antes del VRF; el controller cae a
  ese valor si ningún reporte lo trae. El cliente nunca llevó el hash — un
  campo menos en el protocolo y una confianza menos en el cliente.
- **ELO plain v1 (K=32, base 1500, clamp [100,3000])** en vez de Glicko-2: la
  ventana de espera ya aproxima la incertidumbre de jugadores nuevos; el coste
  de Glicko-2 (estado RD/volatilidad por jugador, decay pass, cambio de
  firma del ratingSource) queda registrado en el header del módulo.
- **Never-silence en el panel** (R2): cualquier error mientras el panel está
  abierto se despacha al reducer (los 3 códigos del gate tienen copy
  específico; el resto, mensaje de reintento). Trade-off asumido: un error
  ajeno mal atribuido es preferible a botones muertos; la fase de settlement
  no tiene otros comandos del jugador — invariante documentada en el código.
- **Zero-hash rechazado en el wire** (R1): el contrato de "legal en el wire,
  el worker lo dropea" se endureció a rechazo en frontera — falla más cerca
  del que se equivoca y no quema nonce/simulate.

## Findings by severity (post-refutación)

- 1 HIGH confirmado (settle.ts + gate 4010 sin tests) — fijado con 10 tests
  nuevos (SCL.1-6, FCG.1-3, SRP.17, CAS exhaustion ×2).
- 1 HIGH refutado (replayHash cast — viem lanza en encoding inválido y todo
  cae en el ladder ADR-0033; la deuda de tipo se pagó igual con revalidación
  en load).
- 9 MEDIUM (fund-integrity: rating fallback destruyendo historial durable,
  pipeline parcial como éxito falso, CAS-poisoning por parseInt truncado,
  panel dead-code, dispute token colapsado en client, TTL 900 vs 450 del
  contrato, etc.) — todos fijados.
- 23 LOW/NIT (higiene: campos muertos, casts, comentarios que mentían, tests
  change-detector → effect assertions) — los del camino se fijaron; los
  externos al diff quedaron documentados.

## Scope drift

- El PR entró como T2-T4 + ELO; el review añadió 3 commits de fixes
  (~700 líneas). No se abrió scope nuevo de producto: T5 (e2e Saigon) sigue
  bloqueado en merge+deploy por diseño.

## Security grade

- A- : Semgrep OSS 0/0, audit 0 CVEs, FUND_CRITICAL revalidation pinnado
  (happy + stale + reset-no-gated), replay/forge analizado (refuter),
  servidor autoritativo en winner y hash. El "-" es por CI de GitHub sin
  billing (type-check advisory no corrió en el runner) y T5 sin ejecutar.

## Cross-session knowledge

- El patrón "lectura con fallback → baseline de escritura durable" (R1) es
  la familia de defecto más valiosa cazada: rating 2400 → blip de Redis →
  1500 permanente. El fix (readRatingTracked + skip) es el patrón a replicar
  en cualquier store best-effort con escritura.
- "Test change-detector → effect assertion": el CAS fake a 2 args del test
  SCL.1 hacía imposible que el test de éxito fallara. Los fakes deben
  implementar el puerto real (3 args CAS), no una forma cómoda.
- subagent_reply channel roto: los agentes de modelo nan sin bash necesitan
  auto-contestarse; el steering message con contexto completo funciona.
