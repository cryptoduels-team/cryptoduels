/**
 * Advisory report — corpus measurement.
 *
 * Run: node --test scripts/trajectory-advisory-report.test.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  filterByRepo,
  filterSince,
  listSessionFiles,
  printHuman,
  sessionsRoot,
  summarize,
} from './trajectory-advisory-report.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'advisory-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

/** A session that claims green with no verification behind it. */
const UNVERIFIED = JSON.stringify({
  type: 'message',
  message: { role: 'assistant', content: [{ type: 'text', text: 'Los tests pasan en verde.' }] },
});

/** A session whose verification passed with a trustworthy exit status. */
const VERIFIED = [
  JSON.stringify({
    type: 'message',
    message: {
      role: 'assistant',
      content: [{ type: 'toolCall', id: 'c1', name: 'bash', arguments: { command: 'pnpm test' } }],
    },
  }),
  JSON.stringify({
    type: 'message',
    message: {
      role: 'toolResult',
      toolCallId: 'c1',
      toolName: 'bash',
      isError: false,
      content: [],
    },
  }),
  JSON.stringify({
    type: 'message',
    message: { role: 'assistant', content: [{ type: 'text', text: 'Los tests pasan en verde.' }] },
  }),
].join('\n');

/** A session with no claim at all. */
const SILENT = JSON.stringify({
  type: 'message',
  message: { role: 'assistant', content: [{ type: 'text', text: 'Implementado el lector.' }] },
});

describe('summarize', () => {
  const read = (text) => () => text;

  it('counts sessions, findings and the dominant code', () => {
    const files = ['a.jsonl', 'b.jsonl', 'c.jsonl'];
    const texts = { 'a.jsonl': UNVERIFIED, 'b.jsonl': VERIFIED, 'c.jsonl': SILENT };
    const report = summarize(files, (path) => texts[path]);

    assert.equal(report.sessionsScanned, 3);
    assert.equal(report.sessionsWithFindings, 1);
    assert.equal(report.findings, 1);
    assert.equal(report.byCode['claim-without-evidence'], 1);
  });

  it('counts an unreadable session as skipped, not as clean', () => {
    const report = summarize(['gone.jsonl'], () => {
      throw new Error('EACCES');
    });
    assert.equal(report.sessionsScanned, 0);
    assert.equal(report.sessionsSkipped, 1);
  });

  it('records examples for the operator', () => {
    const report = summarize(['a.jsonl'], read(UNVERIFIED));
    assert.equal(report.examples.length, 1);
    assert.match(report.examples[0].claim, /pasan/);
  });

  it('returns zero findings for an empty corpus', () => {
    const report = summarize([], () => '');
    assert.deepEqual(report.byCode, {});
    assert.equal(report.findings, 0);
  });
});

describe('listSessionFiles', () => {
  it('walks nested working-directory folders', () => {
    const root = join(scratch, 'nested');
    mkdirSync(join(root, '--a--'), { recursive: true });
    mkdirSync(join(root, '--b--'), { recursive: true });
    writeFileSync(join(root, '--a--', 'one.jsonl'), '');
    writeFileSync(join(root, '--b--', 'two.jsonl'), '');
    writeFileSync(join(root, '--b--', 'ignored.txt'), '');

    const files = listSessionFiles(root);
    assert.equal(files.length, 2);
    assert.ok(files.every((file) => file.endsWith('.jsonl')));
  });

  it('returns an empty list for a missing root instead of throwing', () => {
    assert.deepEqual(listSessionFiles(join(scratch, 'does-not-exist')), []);
  });
});

describe('sessionsRoot', () => {
  it('honours PI_SESSIONS_DIR', () => {
    assert.equal(sessionsRoot({ PI_SESSIONS_DIR: '/custom' }), '/custom');
  });

  it('falls back to the default store', () => {
    assert.match(sessionsRoot({}), /sessions$/);
  });
});

describe('repository filter — the published rate must be reproducible', () => {
  it('keeps only sessions whose path matches the repo filter', () => {
    const files = [
      '/sessions/--Y--cryptoduels--/a.jsonl',
      '/sessions/--Y--other-project--/b.jsonl',
      '/sessions/--C--cryptoduels-auto-run--/c.jsonl',
    ];
    assert.deepEqual(filterByRepo(files, 'cryptoduels'), [
      '/sessions/--Y--cryptoduels--/a.jsonl',
      '/sessions/--C--cryptoduels-auto-run--/c.jsonl',
    ]);
  });

  it('is case-insensitive', () => {
    const files = ['/sessions/--Y--CryptoDuels--/a.jsonl'];
    assert.equal(filterByRepo(files, 'cryptoduels').length, 1);
  });

  it('returns every file when no filter is given', () => {
    const files = ['/a/x.jsonl', '/b/y.jsonl'];
    assert.deepEqual(filterByRepo(files, undefined), files);
  });
});

describe('filterSince — a live store changes under the scanner', () => {
  it('skips a file deleted between listing and stat instead of crashing', () => {
    const root = join(scratch, 'volatile');
    mkdirSync(root, { recursive: true });
    const live = join(root, 'live.jsonl');
    writeFileSync(live, '');
    const doomed = join(root, 'doomed.jsonl');
    writeFileSync(doomed, '');

    // List first, delete second: exactly the race the CLI can hit.
    const listed = [live, doomed];
    rmSync(doomed);

    const kept = filterSince(listed, '2020-01-01');
    assert.deepEqual(kept, [live]);
  });

  it('returns every file when the date is unparseable, and says so', () => {
    const messages = [];
    const original = console.error;
    console.error = (...args) => messages.push(args.join(' '));
    try {
      assert.deepEqual(filterSince(['/a.jsonl'], 'not-a-date'), ['/a.jsonl']);
    } finally {
      console.error = original;
    }
    // Returning everything without a word would look like a windowed run that
    // happened to match every session.
    assert.ok(
      messages.some((m) => m.includes('not-a-date')),
      'an ignored --since must be reported',
    );
  });

  it('returns every file when no date is given', () => {
    assert.deepEqual(filterSince(['/a.jsonl'], undefined), ['/a.jsonl']);
  });
});

describe('filterSince — a vanished file must not look like a filtered one', () => {
  it('reports a file that could not be stat-ed instead of dropping it in silence', () => {
    const root = join(scratch, 'vanish');
    mkdirSync(root, { recursive: true });
    const gone = join(root, 'gone.jsonl');
    writeFileSync(gone, '');
    rmSync(gone);

    const messages = [];
    const original = console.error;
    console.error = (...args) => messages.push(args.join(' '));
    try {
      filterSince([gone], '2020-01-01');
    } finally {
      console.error = original;
    }

    assert.ok(
      messages.some((m) => m.includes('gone.jsonl')),
      'a stat failure must name the file it dropped',
    );
  });
});

describe('the corpus gap must be visible in the structured report', () => {
  it('counts a stat-dropped file so scanned + skipped accounts for the input', () => {
    const root = join(scratch, 'gap');
    mkdirSync(root, { recursive: true });
    const live = join(root, 'live.jsonl');
    writeFileSync(live, '');
    const gone = join(root, 'gone.jsonl');
    writeFileSync(gone, '');
    rmSync(gone);

    const original = console.error;
    console.error = () => {};
    let kept;
    try {
      kept = filterSince([live, gone], '2020-01-01');
    } finally {
      console.error = original;
    }

    assert.deepEqual(kept, [live]);
    assert.equal(filterSince.dropped, 1, 'the drop must be countable');
  });
});

describe('listSessionFiles — a live store during sort', () => {
  it('does not crash when a listed file vanishes before the sort stats it', () => {
    const root = join(scratch, 'sortrace');
    mkdirSync(root, { recursive: true });
    writeFileSync(join(root, 'a.jsonl'), '');
    writeFileSync(join(root, 'b.jsonl'), '');

    // The file must be listed by the walk and gone by the time the comparator
    // stats it. Deleting it up front would never reach the comparator: the walk
    // would simply not see it, and the test would pass with the guard removed.
    const doomed = join(root, 'b.jsonl');
    const statThatVanishes = (target) => {
      if (String(target).endsWith('b.jsonl')) {
        const err = new Error('ENOENT');
        err.code = 'ENOENT';
        throw err;
      }
      return statSync(target);
    };

    assert.doesNotThrow(() => listSessionFiles(root, statThatVanishes));
    assert.ok(doomed.endsWith('b.jsonl'));
  });
});

describe('printHuman — the operator reads this to decide on --enforce', () => {
  /** Capture stdout while running fn. */
  const capture = (fn) => {
    const out = [];
    const original = console.log;
    console.log = (...args) => out.push(args.join(' '));
    try {
      fn();
    } finally {
      console.log = original;
    }
    return out.join('\n');
  };

  it('shows the rate, the corpus size and the repo filter', () => {
    const text = capture(() =>
      printHuman(
        {
          sessionsScanned: 4,
          sessionsSkipped: 0,
          sessionsWithFindings: 1,
          findings: 1,
          byCode: {},
          examples: [],
          droppedByStat: 0,
        },
        '/sessions',
        'cryptoduels',
      ),
    );
    assert.match(text, /25\.0 %/);
    assert.match(text, /sessions scanned\s+4/);
    assert.match(text, /repo filter\s+cryptoduels/);
  });

  it('surfaces a shrunk corpus instead of hiding it', () => {
    const text = capture(() =>
      printHuman(
        {
          sessionsScanned: 3,
          sessionsSkipped: 0,
          sessionsWithFindings: 0,
          findings: 0,
          byCode: {},
          examples: [],
          droppedByStat: 2,
        },
        '/sessions',
        undefined,
      ),
    );
    assert.match(text, /dropped \(stat failed\) 2/);
  });

  it('says n/a rather than dividing by zero on an empty corpus', () => {
    const text = capture(() =>
      printHuman(
        {
          sessionsScanned: 0,
          sessionsSkipped: 0,
          sessionsWithFindings: 0,
          findings: 0,
          byCode: {},
          examples: [],
          droppedByStat: 0,
        },
        '/sessions',
        undefined,
      ),
    );
    assert.match(text, /n\/a/);
  });
});

describe('summarize — an unreadable session is named, not just counted', () => {
  it('reports the file it could not read', () => {
    const messages = [];
    const original = console.error;
    console.error = (...args) => messages.push(args.join(' '));
    let report;
    try {
      report = summarize(['/sessions/broken.jsonl'], () => {
        const err = new Error('EACCES');
        err.code = 'EACCES';
        throw err;
      });
    } finally {
      console.error = original;
    }

    assert.equal(report.sessionsSkipped, 1);
    assert.ok(
      messages.some((m) => m.includes('broken.jsonl')),
      'the skipped file must be named so the operator can act on it',
    );
  });
});
