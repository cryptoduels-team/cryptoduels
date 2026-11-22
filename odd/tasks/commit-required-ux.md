# Commit-Required UX — ODD task

Header: web matchmaking UX fix, director-approved 2026-11-22 (rides branch
feat/bot-liveness-and-commit-ux with bot-fallback-liveness). Fixes the
documented follow-up UX of queue-entry-payments (L7/L9/L10): the commit CTA
lives only in the lobby QueueSection, and crossing route groups loses the
commit state.

## Specs

S1 (defect, verbatim from odd/tasks/queue-entry-payments.md): "Follow-up UX
pendiente: `/matchmaking` (`LiveMatchmaking`) no renderiza el CTA de crear al
recibir `commit_required`; el CTA vive en el lobby. Arreglar antes del E2E
de T6." Live proof (2026-11-22, duels 28-31 e2e): the commit state exists
only in the lobby; the (app)↔(matchmaking) route-group boundary remounts the
WS provider and the reducer state resets.

S2 (ADR-0026 truth, binding): "pairing becomes a three-step dance (pair →
two signatures → confirm) with a real race window, so the product needs an
honest 'waiting for your opponent to confirm' state". The UI must show the
commit step wherever the player is when `match:commit_required` arrives.

S3 (flow truth, binding): WS `queue:join` is sent ONLY from LiveMatchmaking
(/matchmaking); the on-chain commit CTA (`createDuelFromQueue`) is rendered
ONLY by QueueSection (lobby). `match:commit_required` is accepted by the
reducer only from matchPhase 'searching'; `match:found` clears
`commitRequired`. The WS provider is mounted per route group
(`(app)/layout.tsx` and `(matchmaking)/layout.tsx` both mount WsShell).

## Boundary conditions

- One commit CTA in the codebase: reuse QueueSection's create path
  (useCreateDuelFromQueue), never a second implementation of the signing
  flow.
- The WS session must not be dropped while a commit window is open (the
  player must be able to navigate lobby↔matchmaking without losing the
  pairing state) — the fix is the provider mounting point or equivalent
  state persistence, NOT cloning the WS.
- The commit window countdown uses the client-derived deadline (game-reducer
  CM.9/CM.10/CM.11 semantics); never the raw wire value.
- Mock mode keeps working (MockWebSocketProvider path).
- The lobby QueueSection keeps its idle 'Entrar en la cola' flow unchanged.

Slice note (U1+U2): one commit — the card and the single WS boundary are one behavior (the CTA must render AND survive); splitting them would land a CTA that dies on navigation. 296 files green, tsc 0.

## Tasks

| ID | Spec | Route | Commit |
|---|---|---|---|
| U1 | S1, S3 | Web: render the commit CTA in /matchmaking when commitRequired is set (reuse the QueueSection commit path; MatchingState gains the offer) | feat branch |
| U2 | S3 | Web: make the WS session + commitRequired survive lobby↔matchmaking navigation (single provider above the group boundary, or reducer-state persistence per the repo's React 19 patterns) | feat branch |
| U3 | S2 | Web: e2e Saigon two-real-players run against Railway with the new flow (lobby → enterQueue → matchmaking pairing → commit CTA → /duel) as T6 pre-check evidence | feat branch |

## Log

L1 (2026-11-22, director, this session): "Ambas juntas" — implement this
feature on the same branch as bot-fallback-liveness (T1-T4). The consent
scope decision ("Consent completo") applies to the bot task only.
