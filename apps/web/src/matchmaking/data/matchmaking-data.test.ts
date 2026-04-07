import { describe, it, expect } from 'vitest';
import { getTierById, formatElapsedTime } from './matchmaking-data';

describe('getTierById', () => {
  it('MD.1: getTierById(1) returns tier with id 1', () => {
    const tier = getTierById(1);
    expect(tier).toBeDefined();
    expect(tier!.id).toBe(1);
  });

  it('MD.2: getTierById(99) returns undefined', () => {
    expect(getTierById(99)).toBeUndefined();
  });
});

describe('formatElapsedTime', () => {
  it('MD.3: 61000ms → "01:01"', () => {
    expect(formatElapsedTime(61000)).toBe('01:01');
  });
});
