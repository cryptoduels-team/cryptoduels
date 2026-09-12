@events @reorgs @listener
Feature: Manejo de reorgs y recuperación de eventos on-chain

  Como operador del worker
  Quiero detectar y recuperar de reorgs de blockchain y fallos de conexion
  Para mantener la consistencia del estado de duelos

  El EventListener escucha eventos on-chain de Ronin y procesa logs del contrato.
  Debe manejar reorgs (logs removidos), fallback a HTTP polling, checkpoint recovery,
  y transacciones revertidas.

  @bdd @events @reorgs @listener
  Scenario: EventListener detecta reorg — log removido despues de procesado
    Given el worker procesó un log de bloque 1000 con txHash "0xaaa..."
    And el log fue marcado como procesado en el checkpoint store
    When un reorg ocurre y el mismo log aparece con removed=true en bloque 1001
    Then el worker marca el log como removido (removed: true)
    And deshace el estado que el log había actualizado
    And registra { event: "reorg", action: "undo-processed-log", txHash: "0xaaa...", oldBlock: 1000, newBlock: 1001 }

  # @skip — requires real WS transport to test disconnect. WS is mocked (stub) in BDD
  # so there is no actual network socket to drop. Coverage lives in worker unit tests
  # (EventListener reconnect / transport failure).
  @bdd @skip @events @reorgs @listener
  Scenario: WS-HTTPS fallback — EventListener cambia a polling cuando WS se pierde
    Given el EventListener esta conectado a Ronin via WebSocket
    And esta procesando logs del bloque actual en tiempo real
    When la conexion WebSocket se pierde sin reconnect exitoso
    Then el EventListener cambia automaticamente a HTTP polling
    And registra { event: "listener", action: "ws-to-http-fallback", reason: "ws-disconnected" }
    And el polling continua procesando logs desde el ultimo checkpoint

  @bdd @events @reorgs @listener
  Scenario: Checkpoint recovery — worker reinicia y hace backfill desde checkpoint
    Given el worker guardó checkpoint en bloque 999 antes de crashear
    And hay nuevos bloques desde 1000 hasta 1010
    When el worker reinicia y carga el checkpoint de bloque 999
    Then el worker hace backfill de logs desde bloque 1000
    And procesa los logs del bloque 1000 al 1010
    And actualiza el checkpoint al bloque 1010
    And registra { event: "recovery", action: "checkpoint-backfill", fromBlock: 1000, toBlock: 1010 }

  @bdd @events @reorgs @listener
  Scenario: EventListener salta logs de transacciones revertidas (receipt.status !== success)
    Given el EventListener recibe un log del bloque 1005
    And el receipt de la transaccion asociada tiene status "0x0" (revertido)
    When el worker verifica el receipt de la transaccion
    Then el worker salta el log (no lo procesa)
    And no actualiza ningún estado del duelo
    And registra { event: "listener", action: "skipped-reverted-tx", txHash: "0x...", reason: "receipt-status-0" }