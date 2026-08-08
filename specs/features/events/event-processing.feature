Feature: Procesamiento de eventos on-chain

  @events @c2
  Scenario: El worker procesa un evento Deposited
    Cuando el worker procesa evento on-chain
    Entonces el handler deberia invocarse una vez
    Y deberia emitirse el evento BalanceChanged
    Y el evento se proceso correctamente