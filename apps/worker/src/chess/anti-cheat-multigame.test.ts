import { describe, expect, it } from 'vitest';
import {
  checkAntiCheatThreshold,
  getAntiCheatScore,
  updateAntiCheatScore,
} from './anti-cheat-multigame.js';

const PLAYER_A = '0x0000000000000000000000000000000000000001' as `0x${string}`;
const PLAYER_B = '0x0000000000000000000000000000000000000002' as `0x${string}`;

describe('anti-cheat-multigame', () => {
  it('updateAntiCheatScore(wallet, -0.5) for normal game', async () => {
    await updateAntiCheatScore(PLAYER_A, -0.5);
    const score = await getAntiCheatScore(PLAYER_A);
    expect(score.total).toBe(-0.5);
    expect(score.normalCount).toBe(1);
    expect(score.suspectCount).toBe(0);
  });

  it('updateAntiCheatScore(wallet, +3) for suspect game', async () => {
    await updateAntiCheatScore(PLAYER_B, 3);
    const score = await getAntiCheatScore(PLAYER_B);
    expect(score.total).toBe(3);
    expect(score.suspectCount).toBe(1);
    expect(score.normalCount).toBe(0);
  });

  it('score > 10 → FLAG', async () => {
    const wallet = '0x0000000000000000000000000000000000000003' as `0x${string}`;
    for (let i = 0; i < 4; i++) {
      await updateAntiCheatScore(wallet, 3);
    }
    const result = await checkAntiCheatThreshold(wallet);
    expect(result.flagged).toBe(true);
    expect(result.restricted).toBe(false);
    expect(result.banned).toBe(false);
  });

  it('score > 20 → auto-restrict chess access (NOT auto-ban)', async () => {
    const wallet = '0x0000000000000000000000000000000000000004' as `0x${string}`;
    for (let i = 0; i < 7; i++) {
      await updateAntiCheatScore(wallet, 3);
    }
    const result = await checkAntiCheatThreshold(wallet);
    expect(result.restricted).toBe(true);
    expect(result.banned).toBe(false);
  });

  it('unknown wallet returns zero score', async () => {
    const wallet = '0x0000000000000000000000000000000000000099' as `0x${string}`;
    const score = await getAntiCheatScore(wallet);
    expect(score.total).toBe(0);
    expect(score.suspectCount).toBe(0);
    expect(score.normalCount).toBe(0);
  });
});
