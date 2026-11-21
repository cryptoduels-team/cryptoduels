// ci-local-test-utils.mjs — shared helpers for scripts/ci-local.test.mjs
// (stage-script fixtures, temp dirs, and the capture wrapper around
// runStagesConcurrent).

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runStagesConcurrent } from '../ci-local.mjs';

/** Minimal stage literal; callers override fields via extra. */
export const st = (name, cmd, extra = {}) => ({
  name,
  cwd: '.',
  cmd,
  linux: false,
  skipIf: null,
  ...extra,
});

/** Fresh temp dir for stage scripts. */
export const mk = () => mkdtempSync(join(tmpdir(), 'ci-local-test-'));

/** Remove a temp dir. */
export const rm = (dir) => rmSync(dir, { recursive: true, force: true });

/** Write a Node.js script that prints a tag and exits. */
export function writeScript(dir, tag, { delay = 0, exitCode = 0, body } = {}) {
  let main;
  if (body !== undefined) {
    // Custom body: the caller supplies the statements (already async-aware).
    main = `(async () => { ${body.join(' ')} process.exit(${exitCode}); })();`;
  } else if (delay > 0) {
    main =
      `(async () => { await new Promise(r => setTimeout(r, ${delay})); ` +
      `console.log("${tag}"); process.exit(${exitCode}); })();`;
  } else {
    main = `console.log("${tag}"); process.exit(${exitCode});`;
  }
  const pre = body !== undefined ? `import { appendFileSync } from 'node:fs';\n` : '';
  const path = join(dir, `${tag.replace(/[^a-zA-Z0-9_-]/g, '_')}.mjs`);
  writeFileSync(path, `${pre + main}\n`, { encoding: 'utf8' });
  return path;
}

/** Run stages; returns { results, failed, output } with the replayed output. */
export async function runAndCapture(stages, concurrency = 4) {
  let output = '';
  const result = await runStagesConcurrent(stages, concurrency, (chunk) => {
    output += chunk;
  });
  return { ...result, output };
}
