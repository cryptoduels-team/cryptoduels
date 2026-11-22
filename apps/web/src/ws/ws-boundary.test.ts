/**
 * The WS-boundary pin — commit-ux U2 (odd/tasks/commit-required-ux.md S3).
 *
 * The failure mode (duels 28-31 e2e, live): `(app)/layout.tsx` AND
 * `(matchmaking)/layout.tsx` each mounted their own `WsShell`. Crossing the
 * route-group boundary remounted the socket, the reducer state reset, and a
 * live `match:commit_required` pairing evaporated mid-window — the player
 * could not commit from /matchmaking because the state was gone.
 *
 * The fix: ONE WsShell at `(interactive)/layout.tsx`, above both groups.
 * Route groups do not change URLs, so the shell above them does not remount
 * when only the group swaps. This file reads source — the defect is about
 * where a provider mounts, which no runtime assertion can see.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('the WS boundary — one session above the route groups', () => {
  it('(interactive)/layout.tsx mounts the single WsShell', () => {
    const layout = read('app/(interactive)/layout.tsx');
    expect(layout).toMatch(/<WsShell>/);
    expect(layout).toMatch(/from '@\/ws\/WsShell'/);
  });

  it('neither route-group layout mounts its own WsShell', () => {
    for (const group of ['(app)', '(matchmaking)']) {
      const layout = read(`app/(interactive)/${group}/layout.tsx`);
      expect(layout, `${group} must not remount the WS session`).not.toMatch(/<WsShell/);
    }
  });
});
