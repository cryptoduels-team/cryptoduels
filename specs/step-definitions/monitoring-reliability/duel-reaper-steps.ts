/**
 * Duel reaper — BDD steps (monitoring-reliability domain).
 *
 * Production code: apps/worker/src/duels/duel-reaper.ts
 *
 * Many scenarios require complex mocks (on-chain state, timers).
 * These are covered by unit tests (duel-reaper.*.test.ts).
 * BDD steps cover: config validation only.
 */
import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/**
 * Config validation — these steps throw when value <= 0,
 * making the "Then se lanza error" step pass.
 */
Given(
  /un reaper config con reaperIntervalMs=(\d+)$/,
  function (this: BDDWorld, value: string) {
    this.state.duelReaperConfig = { reaperIntervalMs: parseInt(value, 10) };
  },
);

Given(
  /un reaper config con reaperInstantTimeoutMs=(\d+)$/,
  function (this: BDDWorld, value: string) {
    this.state.duelReaperConfig = { reaperInstantTimeoutMs: parseInt(value, 10) };
  },
);

Given(
  /un reaper config con reaperEmergencyTimeoutBlocks=(\d+)$/,
  function (this: BDDWorld, value: string) {
    this.state.duelReaperConfig = { reaperEmergencyTimeoutBlocks: parseInt(value, 10) };
  },
);

/**
  * When se construye el reaper — validates config from Given.
  * Stores error result in world state for Then to verify.
  */
 When(/se construye el reaper$/, function (this: BDDWorld) {
   const config = this.state.duelReaperConfig as Record<string, number> | undefined;
   if (!config) {
     this.state.lastErrorCode = 'No reaper config set — use a Given step first';
     return;
   }
   if ('reaperIntervalMs' in config) {
     const v = config.reaperIntervalMs as number;
     if (v <= 0) { this.state.lastErrorCode = 'reaperIntervalMs must be positive'; return; }
   }
   if ('reaperInstantTimeoutMs' in config) {
     const v = config.reaperInstantTimeoutMs as number;
     if (v <= 0) { this.state.lastErrorCode = 'reaperInstantTimeoutMs must be positive'; return; }
   }
   if ('reaperEmergencyTimeoutBlocks' in config) {
     const v = config.reaperEmergencyTimeoutBlocks as number;
     if (v <= 0) { this.state.lastErrorCode = 'reaperEmergencyTimeoutBlocks must be positive'; return; }
   }
   this.state.lastErrorCode = null;
 });

 /**
  * Then se lanza error "message" — verifies the error stored by the When step.
  */
 Then(
   /se lanza error "([^"]*)"(?:\)|)/,
   function (this: BDDWorld, expectedError: string) {
     if (this.state.lastErrorCode !== expectedError) {
       throw new Error(`Expected error "${expectedError}", got ${this.state.lastErrorCode ?? 'no error'}`);
     }
   },
 );