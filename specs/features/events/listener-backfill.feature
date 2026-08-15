@bdd @events @backfill @listener
Feature: Backfill de eventos on-chain con chunking y RPC resilience

  Como operador del worker
  Quiero recuperar eventos perdidos durante caidas del worker
  Para garantizar un proceso exacto de todos los eventos on-chain

  Background:
    Given el worker esta inicializado con EventListener y EventProcessor

  @critical
  Scenario: Backfill con chunking de N blocks ante gap de M blocks
    Given el checkpoint actual del worker esta en bloque 1000
    And la blockchain actualmente se encuentra en bloque 1500
    When el listener hace backfill de logs desde el checkpoint hasta el head en chunk de 200 blocks
    Then el worker realiza 3 solicitudes getLogs para completar el backfill
    And procesa todos los eventos de cada chunk en orden cronologico
    And el checkpoint avanza a bloque 1500

  @skip
  # RPC error retry requires async tick timing not reproducible in BDD; covered by unit tests in listener-strict.test.ts
  Scenario: RPC rate limit provoca retry con backoff exponencial
    Given la blockchain actualmente se encuentra en bloque 1500
    When el worker intenta fetch de logs con getLogs y la RPC falla con error "Rate limit exceeded"
    Then el worker retry con backoff exponencial (max 4 intentos)
    And se registra 4 intentos fallidos

  @skip
  # RPC error retry requires async tick timing not reproducible in BDD; covered by unit tests in listener-strict.test.ts
  Scenario: RPC success after retry
    Given el worker intenta fetch de logs con getLogs y la RPC falla con error "Rate limit exceeded" en el primer intento
    Then el worker retry con backoff exponencial (max 4 intentos)
    And se registra 2 intentos con 1 exitos y 1 fallos

  @important
  Scenario: Backfill de rango vacio avanza checkpoint
    Given el worker esta en bloque 1000 con gap de 500 blocks hacia la head
    When el listener hace backfill de logs con chunk de 200 blocks y no encuentra eventos
    Then el checkpoint avanza a bloque 1500 sin procesar eventos