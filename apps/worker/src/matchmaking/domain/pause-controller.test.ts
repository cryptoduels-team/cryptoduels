/**
 * MatchmakingPauseController tests.
 * Uses real class, spies on logger for verification.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../logger.js';
import { MatchmakingPauseController } from './pause-controller.js';

describe('MatchmakingPauseController', () => {
  let controller: MatchmakingPauseController;
  let warnSpy: ReturnType<typeof vi.spyOn>;
  let infoSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    controller = new MatchmakingPauseController();
    warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // PC.1 — pause sets isPaused
  it('PC.1: pause(OPERATOR_BALANCE_EMERGENCY) sets isPaused() to true', () => {
    expect(controller.isPaused()).toBe(false);
    controller.pause('OPERATOR_BALANCE_EMERGENCY');
    expect(controller.isPaused()).toBe(true);
  });

  // PC.2 — resume clears pause
  it('PC.2: resume(OPERATOR_BALANCE_EMERGENCY) sets isPaused() to false', () => {
    controller.pause('OPERATOR_BALANCE_EMERGENCY');
    expect(controller.isPaused()).toBe(true);
    controller.resume('OPERATOR_BALANCE_EMERGENCY');
    expect(controller.isPaused()).toBe(false);
  });

  // PC.3 — multi-reason: resume one, still paused
  it('PC.3: with two active reasons, resuming one leaves it paused', () => {
    controller.pause('OPERATOR_BALANCE_EMERGENCY');
    controller.pause('RPC_UNAVAILABLE');
    expect(controller.isPaused()).toBe(true);

    controller.resume('OPERATOR_BALANCE_EMERGENCY');
    expect(controller.isPaused()).toBe(true); // still paused for RPC

    controller.resume('RPC_UNAVAILABLE');
    expect(controller.isPaused()).toBe(false); // all cleared
  });

  // PC.4 — idempotent pause
  it('PC.4: pausing same reason twice logs once', () => {
    controller.pause('OPERATOR_BALANCE_EMERGENCY');
    controller.pause('OPERATOR_BALANCE_EMERGENCY'); // duplicate
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  // PC.5 — idempotent resume
  it('PC.5: resuming a reason that is not active is no-op', () => {
    controller.resume('RPC_UNAVAILABLE');
    expect(infoSpy).not.toHaveBeenCalled();
  });

  // PC.6 — getReason returns first active reason
  it('PC.6: getReason() returns the first active reason', () => {
    expect(controller.getReason()).toBeNull();
    controller.pause('REDIS_UNAVAILABLE');
    expect(controller.getReason()).toBe('REDIS_UNAVAILABLE');
  });

  // PC.7 — getActiveReasons returns all
  it('PC.7: getActiveReasons() returns all active reasons', () => {
    controller.pause('OPERATOR_BALANCE_EMERGENCY');
    controller.pause('RPC_UNAVAILABLE');
    const reasons = controller.getActiveReasons();
    expect(reasons).toHaveLength(2);
    expect(reasons).toContain('OPERATOR_BALANCE_EMERGENCY');
    expect(reasons).toContain('RPC_UNAVAILABLE');
  });
});
