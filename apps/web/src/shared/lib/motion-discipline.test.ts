/**
 * The rule that keeps the contract from decaying, enforced on the source tree.
 *
 * Two things are checked, both of which were true by hand only for a while:
 *
 * 1. No component picks its own duration. The PR that introduced the tokens left
 *    `{ duration: 0.3 }` in `LiveDuelContent` and three `duration-[800ms]` classes
 *    in the duel surfaces because nothing failed when they were missed. A test
 *    that reads the tree is the only thing that fails when the next one is added.
 * 2. An infinite loop runs `linear`. An `easeOut` loop stutters at every cycle
 *    boundary, and four loops in this repo shipped that way.
 *
 * Documented exclusions, each with a reason rather than a blanket ignore:
 * - `landing/**` is GSAP scrolltelling: scroll-driven choreography, not UI
 *   transition, and it is out of the contract by decision (see MOTION.md §6).
 * - `shared/lib/motion.ts` declares spring presets; `duration` there is Motion's
 *   own spring parameter (`visualDuration`), not a tween length.
 * - `duration: 0` is the absence of an animation, not a timing choice.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { motionCssVars } from './motion-tokens';

// Vitest runs with cwd = apps/web (see the package test script).
const SRC = resolve(process.cwd(), 'src');

const EXCLUDED_PATHS = ['landing', join('shared', 'lib', 'motion.ts')];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(entry.name)) return [];
    if (/\.test\.(ts|tsx)$/.test(entry.name)) return [];
    return [path];
  });
}

/** Comments mention timings while explaining them; only code is scanned. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

const files = sourceFiles(SRC)
  .map((path) => ({
    path,
    rel: relative(SRC, path),
    source: stripComments(readFileSync(path, 'utf8')),
  }))
  .filter(({ rel }) => !EXCLUDED_PATHS.some((excluded) => rel.startsWith(excluded)));

describe('motion discipline', () => {
  it('reads the source tree it claims to read', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('no component hardcodes a duration', () => {
    const offenders: string[] = [];
    for (const { rel, source } of files) {
      for (const match of source.matchAll(/duration:\s*(\d+(?:\.\d+)?)/g)) {
        if (Number(match[1]) === 0) continue; // absence of animation
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} — duration: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no className hardcodes a Tailwind duration', () => {
    // The first version of this guard only looked at `duration: <number>` in TS,
    // so it could not see `transition-colors duration-200` — a duration chosen
    // in markup instead of in the contract. Both are the same decision.
    const offenders: string[] = [];
    for (const { rel, source } of files) {
      for (const match of source.matchAll(/duration-(?:\[[0-9]+ms\]|[0-9]+)/g)) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} — ${match[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('a className only references variables the contract owns', () => {
    const contract = new Set<string>(motionCssVars);
    const offenders: string[] = [];
    for (const { rel, source } of files) {
      for (const match of source.matchAll(/var\((--(?:motion|ease)[a-z-]*)\)/g)) {
        if (contract.has(match[1])) continue;
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} — ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no component hardcodes a delay', () => {
    // The same decision as a duration, and the guard missed it for two rounds:
    // `delay: 0.15` and `delay: 0.05` sat in the tree while the rule said
    // "no component picks its own duration". A beat comes from `motionDelayS`.
    const offenders: string[] = [];
    for (const { rel, source } of files) {
      for (const match of source.matchAll(/delay:\s*(\d+(?:\.\d+)?)/g)) {
        if (Number(match[1]) === 0) continue;
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} — delay: ${match[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('no CSS shorthand in a string hardcodes a time', () => {
    // `transition: 'transform 0.8s ease-out'` is a duration written where neither of
    // the rules above can see it — which is how two 800 ms matchmaking glows survived
    // a PR whose whole thesis was the 300 ms ceiling.
    const offenders: string[] = [];
    for (const { rel, source } of files) {
      for (const match of source.matchAll(
        /(?:transition|animation)\s*:\s*['"`][^'"`]*?(\d*\.?\d+(?:ms|s))\b/g,
      )) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${rel}:${line} — ${match[0].slice(0, 60)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every infinite loop is linear', () => {
    const offenders: string[] = [];
    for (const { rel, source } of files) {
      for (const match of source.matchAll(/repeat:\s*(?:Number\.POSITIVE_INFINITY|Infinity)/g)) {
        // The transition object is a few lines around the repeat declaration; a
        // window is enough because these are object literals, not computed config.
        const window = source.slice(Math.max(0, match.index - 200), match.index + 200);
        if (!window.includes("'linear'")) {
          const line = source.slice(0, match.index).split('\n').length;
          offenders.push(`${rel}:${line} — repeat without linear`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
