/**
 * SLOWLOG: config, defensive parsing, a refused CONFIG, and wrap-safe reporting.
 *
 * The reporter is the interesting part: a full SLOWLOG (max-len reached) must not
 * re-report old entries, and a first poll must learn the high-water mark instead
 * of dumping the backlog as if it were happening now.
 */

import { describe, expect, it } from 'vitest';
import {
  configureSlowlog,
  createSlowlogReporter,
  DEFAULT_SLOWLOG_MAX_LEN,
  DEFAULT_SLOWLOG_THRESHOLD_MICROS,
  MAX_LOGGED_ARG_LEN,
  parseSlowlogEntries,
  resolveSlowlogConfig,
} from './redis-slowlog.js';

type Entry = [number, number, number, string[], string, string];

const entry = (id: number, durationMicros = 20_000, args = ['GET', 'key'] as string[]): Entry => [
  id,
  1_700_000_000 + id,
  durationMicros,
  args,
  '127.0.0.1:1234',
  '',
];

describe('resolveSlowlogConfig', () => {
  it('is enabled with documented defaults', () => {
    expect(resolveSlowlogConfig({})).toEqual({
      thresholdMicros: DEFAULT_SLOWLOG_THRESHOLD_MICROS,
      maxLen: DEFAULT_SLOWLOG_MAX_LEN,
    });
  });

  it('honours an explicit threshold and length', () => {
    expect(
      resolveSlowlogConfig({ REDIS_SLOWLOG_THRESHOLD_MICROS: '5000', REDIS_SLOWLOG_MAX_LEN: '64' }),
    ).toEqual({ thresholdMicros: 5000, maxLen: 64 });
  });

  it('falls back to the default instead of disabling on a bad number', () => {
    expect(resolveSlowlogConfig({ REDIS_SLOWLOG_THRESHOLD_MICROS: 'ten' })?.thresholdMicros).toBe(
      DEFAULT_SLOWLOG_THRESHOLD_MICROS,
    );
  });

  it.each(['false', '0', 'off', 'FALSE'])('disables on %s', (flag) => {
    expect(resolveSlowlogConfig({ REDIS_SLOWLOG_ENABLED: flag })).toBeUndefined();
  });
});

describe('parseSlowlogEntries', () => {
  it('reads the six-element shape Redis returns', () => {
    expect(parseSlowlogEntries([entry(7)])).toEqual([
      {
        id: 7,
        timestamp: 1_700_000_007,
        durationMicros: 20_000,
        command: 'GET key',
        clientAddr: '127.0.0.1:1234',
      },
    ]);
  });

  it('skips malformed rows instead of losing the whole poll', () => {
    expect(parseSlowlogEntries([entry(1), 'garbage', [], [1, 2]])).toHaveLength(1);
  });

  it('returns nothing for a non-array payload', () => {
    expect(parseSlowlogEntries({ nope: true })).toEqual([]);
  });

  it('keeps the command and its key, and drops the values', () => {
    // Values carry session material and wallet addresses; a slow command must
    // not turn observability into data exposure.
    const entry: unknown[] = [
      9,
      1_700_000_009,
      30_000,
      ['SET', 'cryptoduels:session:0xabc', 'eyJhbGciOiJIUzI1NiJ9.payload.signature'],
      '127.0.0.1:1234',
      '',
    ];
    expect(parseSlowlogEntries([entry])[0]?.command).toBe('SET cryptoduels:session:0xabc');
  });

  it('truncates an oversized key instead of shipping a multi-kilobyte line', () => {
    const longKey = 'k'.repeat(500);
    const entry: unknown[] = [1, 1_700_000_001, 1_000, ['GET', longKey], '127.0.0.1:1', ''];
    const command = parseSlowlogEntries([entry])[0]?.command ?? '';
    expect(command.length).toBe('GET '.length + MAX_LOGGED_ARG_LEN + '...'.length);
    expect(command.endsWith('...')).toBe(true);
  });
});

describe('configureSlowlog', () => {
  it('sets both commands and reports success', async () => {
    const calls: (string | number)[][] = [];
    const events: Record<string, unknown>[] = [];
    const accepted = await configureSlowlog(
      {
        call: async (...args: (string | number)[]) => {
          calls.push(args);
        },
      },
      { thresholdMicros: 5000, maxLen: 64 },
      (payload) => events.push(payload),
    );
    expect(accepted).toBe(true);
    expect(calls).toEqual([
      ['CONFIG', 'SET', 'slowlog-log-slower-than', '5000'],
      ['CONFIG', 'SET', 'slowlog-max-len', '64'],
    ]);
    expect(events[0]?.action).toBe('redis:slowlog_configured');
  });

  it('survives a managed Redis that forbids CONFIG', async () => {
    const events: Record<string, unknown>[] = [];
    const accepted = await configureSlowlog(
      {
        call: async () => {
          throw new Error("NOPERM this user has no permissions to run the 'config' command");
        },
      },
      { thresholdMicros: 5000, maxLen: 64 },
      (payload) => events.push(payload),
    );
    expect(accepted).toBe(false);
    expect(events[0]?.action).toBe('redis:slowlog_config_denied');
  });
});

describe('createSlowlogReporter', () => {
  const config = { thresholdMicros: 10_000, maxLen: 4 };

  it('learns the high-water mark on the first poll instead of reporting the backlog', async () => {
    const events: Record<string, unknown>[] = [];
    const reporter = createSlowlogReporter({
      redis: { call: async () => [entry(1), entry(2)] },
      config,
      log: (payload) => events.push(payload),
    });
    expect(await reporter.poll()).toBe(0);
    expect(events).toEqual([]);
  });

  it('reports only entries newer than the last one seen, surviving a wrapped log', async () => {
    const events: Record<string, unknown>[] = [];
    let rows: unknown = [entry(1), entry(2)];
    const reporter = createSlowlogReporter({
      redis: { call: async () => rows },
      config,
      log: (payload) => events.push(payload),
    });

    await reporter.poll();
    // Log wrapped: ids 1 and 2 are gone, 3 and 4 are the newest.
    rows = [entry(3), entry(4)];
    expect(await reporter.poll()).toBe(2);
    expect(events.map((event) => event.slowlogId)).toEqual([3, 4]);
    expect(events[0]?.action).toBe('redis:slow_command');
  });

  it('caps one report and says how many entries it left out', async () => {
    const events: Record<string, unknown>[] = [];
    let rows: unknown = [];
    const reporter = createSlowlogReporter({
      redis: { call: async () => rows },
      config,
      log: (payload) => events.push(payload),
      maxEntriesPerReport: 1,
    });
    await reporter.poll();
    rows = [entry(1), entry(2), entry(3)];
    expect(await reporter.poll()).toBe(1);
    expect(events.at(-1)?.action).toBe('redis:slowlog_backlog');
    expect(events.at(-1)?.notReported).toBe(2);
  });

  it('does not stop reporting when the read fails once', async () => {
    const events: Record<string, unknown>[] = [];
    let fail = true;
    const reporter = createSlowlogReporter({
      redis: {
        call: async () => {
          if (fail) throw new Error('connection reset');
          return [entry(1)];
        },
      },
      config,
      log: (payload) => events.push(payload),
    });
    expect(await reporter.poll()).toBe(0);
    expect(events[0]?.action).toBe('redis:slowlog_read_failed');
    fail = false;
    expect(await reporter.poll()).toBe(0);
  });
});
