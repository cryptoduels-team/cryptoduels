# VRF Request Machine (XState v5)

**Increment 1 of 2.** This file system models the VRF request lifecycle as a
standalone XState v5 actor (states: REQUESTED → PENDING_CALLBACK → FULFILLED /
TIMED_OUT).  It is **not yet wired into production flows** — the `VRF_USE_XSTATE`
flag in `src/config/env-validator.ts` defaults to `false` and no producer
calls `createVrfRequestActor` yet.

**Cutover pending.**  The producer side (duel-creator / reaper / pendingVrf map
in `state.ts`) and the consumer side (VRF callback handler in `events/vrf.ts`)
will be migrated in the next PR.  Until then, the existing `pendingVrf` Map and
reaper-based block-scan remain the single source of truth for VRF state
management.