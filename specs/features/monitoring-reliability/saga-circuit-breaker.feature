@capa1
Feature: Saga circuit breaker — createDuel
  # ✅ Cubierto por unit tests: saga.createDuelAborted, saga.onMatchResolved
  # ❌ BDD eliminado: requiere full worker context (Redis, blockchain, WS)
  #    Estos escenarios NO pueden ejecutarse en BDD sin stubs spec-bypass,
  #    lo que los convierte en falsos positivos (principio D2 bdd-gherkin).
  #    Cobertura real en:
  #    - apps/worker/src/ws/saga/create-duel-saga-abort.test.ts (saga.createDuelAborted)
  #    - apps/worker/src/ws/saga/create-duel-saga-abort.test.ts (saga.onMatchResolved)
  #    - apps/worker/src/ws/saga/create-duel-saga.ts (@resetDuelCircuitBreaker export)

  Como sistema backend
  Quiero pausar todo matchmaking cuando createDuel falla
  Para no sobrecargar un contrato on-chain que no responde

  # Este feature requiere full worker context para ejecutar código real.
  # Se cubre mediante unit tests en el worker con fixtures de Redis, blockchain, y WS.