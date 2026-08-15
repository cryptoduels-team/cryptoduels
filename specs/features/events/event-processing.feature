@bdd @events @c2
Feature: Procesamiento de eventos on-chain

  Como operador del worker
  Quiero procesar eventos on-chain del Vault contract
  Para mantener el estado local sincronizado con la blockchain

  Scenario: El worker procesa un evento Deposited
    Cuando el worker procesa evento on-chain
    Entonces el handler deberia invocarse una vez
    Y deberia emitirse el evento BalanceChanged
    Y el evento se proceso correctamente