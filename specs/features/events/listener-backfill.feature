@events @backfill @listener
Feature: Backfill de eventos on-chain con chunking y RPC resilience

  Como operador del worker
  Quiero recuperar eventos perdidos durante caidas del worker
  Para garantizar un proceso exacto de todos los eventos on-chain

  Background:
    Given el worker esta inicializado con EventListener y EventProcessor

  @bdd @critical
  Scenario: Backfill con chunking de N blocks ante gap de M blocks
    Given el checkpoint actual del worker esta en bloque 1000
    And la blockchain actualmente se encuentra en bloque 1500
    When el listener hace backfill de logs desde el checkpoint hasta el head en chunk de 200 blocks
    Then el worker realiza 3 solicitudes getLogs para completar el backfill
    And procesa todos los eventos de cada chunk en orden cronologico
    And el checkpoint avanza al objetivo del sweep (head menos el margen de confirmaciones)

  @bdd @critical
  Scenario: RPC rate limit provoca retry con backoff exponencial
    Given la blockchain actualmente se encuentra en bloque 1500
    And la RPC falla con error "Rate limit exceeded"
    When el listener hace backfill de logs desde el checkpoint hasta el head
    Then el worker no crash (error de RPC manejado silenciosamente)

  @bdd @critical
  Scenario: RPC success after retry
    Given el checkpoint actual del worker esta en bloque 1000
    And la blockchain actualmente se encuentra en bloque 1500
    And la RPC falla con error "Rate limit exceeded" en el primer intento
    When el listener hace backfill de logs desde el checkpoint hasta el head con countdown

  @bdd @important
  Scenario: Backfill de rango vacio avanza checkpoint
    Given el worker esta en bloque 1000 con gap de 500 blocks hacia la head
    When el listener hace backfill de logs con chunk de 200 blocks y no encuentra eventos
    Then el checkpoint avanza a bloque 1500 sin procesar eventos