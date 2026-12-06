# Auto-commit: emparejamiento fluido (una firma percibida)

## Specs

S1 (director, 2026-12-06, verbatim): «El emparejamiento tiene un montón de pasos
innecesarios. Debería ser SOLO la primera firma al seleccionar tipo de juego y
tier, y que empareje e inicie de forma automática. Tener un contador de 90
segundos para crear un duelo manualmente cuando ya has iniciado el
emparejamiento carece de lógica. Hay que eliminarlo.»

S2: El botón manual «Crear duelo» NO debe existir como paso requerido. Al llegar
`match:commit_required`, el cliente lanza la firma de `createDuelFromQueue`
automáticamente (el jugador ya quiso iniciar con la primera firma).

S3: El countdown de 90 s (PENDING_MATCH_TTL_MS) desaparece como UI dominante;
queda solo como estado secundario «esperando confirmación» cuando la firma del
lateral propio ya está en curso/hecha y se espera a que el rival confirme.

S4: Cancelar la firma en la wallet es un decline deliberado (mensaje claro,
encolar de forma limpia), nunca un error genérico del sistema.

S5 (invariante de dinero, ADR-0022/0036 — NO negociable): cada firma sigue
pagando gas + VRF desde la cuenta del jugador. Nada de esto mueve el pago al
operator ni prepga el VRF en el vault. El cambio es de UX, no de quién firma.

S6: El revert on-chain de la creación (screenshot QA 2026-12-06) se diagnostica
y cubre: el error mapeado a causa real (entry expirada/mismatch/in-duel) con
acción clara, y el caso cubierto por test.

## Tasks

- T1 (S2,S3,S4) [web] [commit: feat(queue): commit automático al emparejar]:
  auto-commit en CommitRequiredCard/LiveMatchmaking al recibir
  commit_required; sin CTA manual; countdown oculto salvo estado secundario;
  wallet-reject → decline limpio.
- T2 (S6) [web] [commit: fix(queue): errores de creación mapeados]:
  parseQueueError mejora el mapeo de reverts (NotReady/PlayerInDuel/
  QueueAmountMismatch → causa + acción), + test RED→GREEN.
- T3 (S1,S3) [docs] [commit: docs(product): flujo de emparejamiento fluido]:
  SPEC/CONVENTIONS nota del nuevo flujo + narrativa en el doc.
- T4 (todo) [verify] [commit: chore(repo): verificación]: web test:run, tsc,
  biome, pre-push gates.

## Log

- L2 (2026-12-06): T1-T3 implemented and verified. CommitRequiredCard fires the
  create sign automatically on mount (fire-once ref guards StrictMode; expired
  windows never fire — the sweeper re-queues); no manual CTA and no dominant
  countdown (S3 "esperando confirmación del rival" secondary line only).
  parseQueueError: NotReady + QueueAmountMismatch now read as automatic
  re-queue notices (S6 covers the QA revert class from the screenshot
  — entry mismatch/expiry — instead of a generic on-chain error).
  Constitution [3] annotated with AUTO-COMMIT (who-signs/pays unchanged).
  Tests RED→GREEN: CommitRequiredCard AC.1-3 (auto-fire observable, expired
  no-fire, wallet-cancelled maps as deliberate decline), QE.11 reworded +
  QE.20; pinned CQ.5/LQ.3 to the new copy. web 2653/2653, tsc 0, biome clean.
- L1 (2026-12-06): director aprueba A+C ahora y session key (ERC-4337,
  ADR-0022 §4) como feature en paralelo (quedará en su propio ODD/ADR).
  Antecedente de revisión::  matchmaking reviews (ver Engram
  canonical/reviews-superseded-matchmaking) cerraron una serie de defectos del
  commit flow que este feature debe respetar: INV-MonotonicMatchPhase,
  unmount-cleanup durante commit window (R2-2), error case.