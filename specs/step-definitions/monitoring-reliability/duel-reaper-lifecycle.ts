/**
 * Duel reaper — BDD steps (monitoring-reliability domain).
 *
 * Production code: apps/worker/src/duels/duel-reaper.ts
 *
 * Config validation steps (se construye el reaper, se lanza error) are
 * the only uniquely owned steps here. Lifecycle steps (start/stop idempotency)
 * are in balance-monitor-when-then.ts and shared via the balance-monitor.feature.
 */
import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';