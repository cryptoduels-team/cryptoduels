---
name: state-machine-patterns
description: State machines para flujos de negocio CryptoDuels — 5 domain machines (duel lifecycle, player session, VRF request, operator tx, wallet UI) + DuelStatus on-chain. Transition maps tipados, guards puros, side effects separados, cross-machine invariants. XState v5 para worker/duel complejo, useReducer para wallet UI lineal. Triggers on state-machine, transition-map, pipeline-states, workflow-lifecycle, guard-condition, duel-status, VRF, player-session, operator-tx, wallet-state, finite-state-machine, InvalidTransitionError. Trigger: cuando implementes state machines, transitions, guards, lifecycle management o flujos multi-estado
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

