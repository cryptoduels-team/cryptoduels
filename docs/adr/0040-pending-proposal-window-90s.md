# The pending-proposal window is 90 seconds

A matched pair now has 90 seconds for one side to sign `createDuelFromQueue`
(`PENDING_MATCH_TTL_MS = 90_000`), up from 45 seconds. The sweep interval
forks from the same constant (`TTL/3`), so the sweeper cadence follows
automatically.

## Context

The pairing layer is off-chain Redis (ADR-0026); after a match the worker
notifies both players (`match:commit_required`) and either side signs
`createDuelFromQueue`, carrying the gas and the VRF fee. Whoever signs second
reverts atomically — no double creation. If nobody signs within the proposal
window, the sweeper dissolves the pairing and restores both players to the
queue at their original positions (`apps/worker/src/matchmaking/pending-sweeper.ts`).

The money commitment window that bounds this from above is the queue entry
itself: `QueueEntryTtl` is **600 seconds** on-chain
(`contracts/contracts/CryptoDuelsVaultQueue.sol`, `QUEUE_TTL`), and the
contract's `createDuelFromQueue` requires the live entry — so the proposal
window must always dissolve well before the escrowed entries age out.

The 45-second window was tuned pre-lobby-one-button, when the client already
held a freshly read entry state. The lobby-one-button flow changed the timing
budget: the side that signs reads its queue entry over the public Saigon RPC
(read-after-write lag plus TanStack revalidation), and the client-side commit
gate (`apps/web/src/matchmaking/ui/LiveMatchmaking.tsx`) only joins the queue
once its entry read comes back active. The lobby-one-button e2e (spec 03) lost
this race consistently: the proposal expired (`pairing:proposals_expired`)
while player B was still waiting for its entry read to converge — 14
instrumented runs before the cause was pinned (engram
tech-debt/ws-delivery-resilience/lobby-one-button-e2e, obs 6990 series).

Two standing constraints frame the change:

- **Bot-vs-human precedence** (odd/tasks/bot-fallback-liveness.md): the
  fallback bot fires at 5s and interleaves with the queue-sweep cadence; the
  argument that the bot wins the race while `TTL > tier-1 queue timeout (30s)`
  is unchanged at 90s (90 > 30 still holds).
- **Chair queue-timeout tiers** (`apps/worker/src/matchmaking/queue-timeout.ts`);
  tier-1 exposes 30 seconds of queue patience. The proposal window only
  matters *after* pairing, so raising it never delays pairing decisions.

## Decision

We will set the pending-proposal window to **90 seconds**
(`PENDING_MATCH_TTL_MS = 90_000` in
`apps/worker/src/matchmaking/pending-match.ts`), keeping it (a) far inside the
600-second on-chain queue entry TTL so a stalled pairing dissolves first and
the sweeper re-queues both players while their escrowed entries are live, and
(b) above the 30-second tier-1 queue timeout so the fallback-bot precedence
argument (odd/tasks/bot-fallback-liveness.md) is untouched.

This applies to every tier and every game type: the proposal window is a
single worker constant, not per-tier config.

## Consequences

- **Positive**: a slow-RPC client gets real signing room instead of racing a
  45-second window; human players on congested networks get the same relief;
  the sweeper interval forks from the constant, so the dissolve-and-requeue
  cadence tracks automatically with no second tuning point.
- **Negative**: a pair where both sides close the tab now holds their escrowed
  queue entries technically-live for up to 90 seconds before the requeue —
  twice today's ghost window; the tier-1 lobby shows "searching" for up to
  90 extra seconds when the counterpart abandoned; and the mid-tier
  "waiting for opponent" UX stretches (though the countdown card still
  renders).
- **Trade-off**: we accept a wider ghost-pairing window (dissolve still
  happens, order restored) in exchange for the pair actually signing — at 45s
  the window was the binding constraint on real duels from slow clients.

## Alternatives considered

- **Keep 45s and make the test retry instead**: rejected — the retry (second
  "Buscar oponente" click) only re-navigates; if the RPC read converges after
  the proposal already dissolved, the retry cannot resurrect a pairing that
  was undone. The window is the resource the client needs.
- **Make the TTL per-tier config** (`env-schema.ts` intField): rejected for
  now — one global constant with a guard test is one tuning point and one
  incident surface; per-tier tuning is warranted only if tier-1 churn proves
  the 90s hurts the high-traffic tier.
- **Compute the window from the on-chain `QUEUE_ENTRY_TTL` at runtime**
  (e.g. TTL/6): rejected — it couples a worker UX constant to a contract
  constant via an extra `eth_call`; the 600s boundary is stable and the guard
  test pins the relation mechanically.
- **30s, aggressive**: rejected — it re-creates today's race for every slow
  client; the sweep turning quick does not help if duels dissolve before
  either client could sign.

## PER — Path Erasure Rate

- **Rutas borradas**: ninguna — este cambio no toca superficie de ataque, ni
  privilegios, ni rutas de confianza. Es una constante temporal de un
  disolutor de emparejamientos off-chain.
- **Rutas restringidas**: la ruta de "propuesta expirada" conserva su requeue
  atómico (`requeuePair` en Lua) — una propuesta disuelta no puede
  resucitarse ni por replay ni por URL manipulada; el sweeper sigue siendo el
  único código que limpia propuestas pendientes.
- **Residual monitorizado**: la línea `pairing:proposals_expired` del sweeper
  sigue siendo la señal de emparejamientos abandonados; una tasa creciente
  tras este cambio (ventana fantasma mayor) es visible en los dashboards de
  matchmaking y en los monitores Axiom de `docs/runbooks/alerts-axiom.md`.
- **Invariantes intactas**: la invariante de escrow
  (`sum(balances)+totalEscrow+accFees == USDC.balanceOf(vault)`) queda
  intacta — la propuesta disuelta reembolsa íntegro, el dinero nunca está en
  riesgo durante la ventana; las propiedades #1 (requeue FIFO estricto en la
  posición original) y #7 (`DuelCreated` como única señal canónica) de
  `ADR-0026` siguen sosteniéndose.

## Checklist references

Touches no `docs/product/PRE-MAINNET-CHECKLIST.md` item: no contract change,
no dependency, no custody path — a backend UX timing constant with its guard
test updated in the same commit.
