# Chance-duel resolution: single owner (ADR-0033)

Feature: implement ADR-0033. One settle ladder for chance duels, one owner, honest UI.
Spec source: `docs/adr/0033-chance-duel-resolution-single-owner.md` (approved 2026-11-12).

## Specs

- **S1** — A chance (non-skill) duel in ACTIVE is **never refunded while it can still
  settle**. The reaper runs the settle ladder before the expiration refund; only an
  `escalate` outcome (the ladder is structurally unavailable) falls through to
  `expireDuel` past the on-chain deadline. Director: *"Debe funcionar con lo mínimo e
  indispensable"*.
- **S2** — The worker **refuses to boot** when
  `FALLBACK_MIN_AGE + FALLBACK_REVEAL_DISTANCE >= duelExpirationBlocks`, because with
  that inversion the permissionless fallback loses its own race by construction.
  Reads all three values on-chain; a read failure does not block boot (transient RPC),
  but a successful read that violates the invariant aborts startup.
- **S3** — `VRF_AUTO_FULFILL_QA` and `VRF_AUTO_FULFILL` are removed from the worker:
  env schema, validator, code path and the tests that only existed to pin them.
  Director: *"Los 5 scripts que se conviertan en runbook"* (adjacent cleanup of
  dead QA machinery).
- **S4** — The web never claims progress it cannot observe: a duel that the chain
  ended as expired or cancelled stops showing "normalmente tarda menos de 15 minutos"
  and states the real outcome, on the duel screen **and** while still on
  `/matchmaking`.
- **S5** — The VRF forensic queries used to diagnose this (vault duel state, one event
  scan under the 200-block RPC cap, creation-receipt inspection, coordinator topic
  histogram, fallback/expiration windows) live in a runbook, not in throwaway
  untracked scripts.
- **S6** — `PRE-MAINNET-CHECKLIST` D4 closes as a structural property; B13's premise
  is corrected to the single-owner ladder.

## Tasks

| ID | Spec | Route | Unit |
|---|---|---|---|
| T1 | S1 | worker | U1 — reorder the chance-duel ladder, expire last |
| T2 | S2 | worker | U1 — boot guard against inverted timings |
| T3 | S3 | worker | U2 — delete the VRF_AUTO_FULFILL flag family |
| T4 | S4 | frontend | U3 — honest expiry/cancel on `/duel` and `/matchmaking` |
| T5 | S5 | docs | U4 — `runbooks/vrf-forensics.md` from the 5 probes |
| T6 | S6 | docs | U4 — checklist D4/B13 + ADR-0033 status |

## Log

- **L1** (2026-11-12, verbatim): "Lo apruebo, el ADR-0033. Procede con el PR
  implementador, y acepto tu recomendación del hueco nº 5 (UI honesta). Los 5 scripts
  que se conviertan en runbook"
- **L2** (2026-11-12, contexto previo del director): "CryptoDuels es eso: una
  plataforma gaming web3 donde entras, depositas USD cripto, seleccionas un tipo de
  juego, te unes a la cola, te empareja con alguien, juegas y ganas/pierdes. NADA MÁS."
  → lo mínimo indispensable; nada de maquinaria nueva.
- **L3** (evidencia, 2026-11-12): duelo 10 expirado en +322 bloques por el keeper con
  CERO `FallbackAnnounced`; coordinador VRF de Saigon con 5 peticiones y 0
  cumplimientos en ~200 000 bloques; `duel-reaper-stale.ts:161` pone la expiración
  antes del fallback y su propio comentario admite que el fallback no puede terminar
  antes de la expiración.

## Commits

| Tarea | Commit | Evidencia |
|---|---|---|
| T1 | `191cc1471` | RED primero (`ADR-0033 S1` fallaba con 0 llamadas a `announceFallback`), luego verde. 3 tests codificaban el orden viejo y se reescribieron. `src/duels` 309/309. |
| T2 | `ced6f6160` | 4 tests nuevos (inversión, margen, expiración deshabilitada, RPC caído). `src/config` 82/82. |
| T3 | `25868ae54` | 5 tests nuevos del resolutor; la flag ya no puede dispararse contra un coordinador canónico. `src/duels`+`src/matchmaking` 653/653. |
| T5 | `030d4c7ca` | Runbook `vrf-forensics.md`; los 5 scripts `diag-*.ts` eliminados tras documentarlos. |
| T6 | `4b4729c25` | Checklist D4 → DONE; B13 con premisa corregida; runbook de callback actualizado. |

Verificación acumulada: `pnpm --filter worker test:run` → **3033 passed, 4 skipped** (301 archivos).

## Desviación registrada (a decisión del director)

T3 se implementó como **fail-closed por dirección** (la flag se ignora si el coordinador
configurado es el canónico de Ronin) en lugar de borrar `fulfillPendingVrf`. Motivo:
esa ruta no es solo una flag, está cableada en la saga del bot
(`matchmaking/bot-saga-deps.ts`) que el director usa para probar. El ADR pedía borrar el
camino de código; borrarlo habría eliminado el bucle de QA junto con la trampa. La regla
nueva hace la trampa imposible igual y conserva la QA contra un coordinador mock.

## Pendiente de decisión del director

`VRF_AUTO_FULFILL_QA` sigue presente en las variables de Railway de producción. Ya es
inocuo (la guarda lo fuerza a off), pero el ADR pide retirarlo del entorno. Comando:
`railway variables --service worker --remove VRF_AUTO_FULFILL_QA`.
Además, la tx del Safe (`setDuelExpirationBlocks(900)`) es requisito para que el guard
no aborte el arranque en Saigon: con 300 la inversión sigue vigente y el worker, por
diseño, se negará a arrancar. **Orden obligatorio: primero la tx, después el deploy.**
