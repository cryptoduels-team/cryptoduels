/**
 * Build-time env guard for the web app.
 *
 * Why at build time: a malformed public env value is invisible until a user opens
 * the page and gets a blank screen, because `process.exit` does not exist in a
 * browser (see `src/config/env.ts`) and the client can only throw. Failing here
 * turns a production incident into a red build.
 *
 * What it catches, precisely: every field in `webEnvSchema` has a default or is
 * optional, so a MISSING variable passes. This fails only on a value that is
 * present and invalid — a typo in an address, a `CHAIN_ID` that is not an
 * integer, an RPC URL that is not a URL. Absence is not the enemy; malformed is.
 *
 * Values are trimmed before validation on purpose: `vercel env add` stores a
 * trailing newline, and rejecting that would break deploys for a variable the app
 * already tolerates by trimming it at read time. The guard must agree with the
 * runtime, or it becomes a different source of truth.
 *
 * Only names and zod messages are printed, never a raw value.
 */
import { webEnvSchema } from '@cryptoduels/shared/env/env-schema';

const normalized = Object.fromEntries(
  Object.entries(process.env).map(([key, value]) => [key, value?.trim()]),
);

const parsed = webEnvSchema.safeParse(normalized);

if (parsed.success) {
  console.log(`✔ web env valid (${Object.keys(webEnvSchema.shape).length} variables)`);
  process.exit(0);
}

// One line per variable: zod reports the same field once per issue.
const problems = new Map<string, string>();
for (const issue of parsed.error.issues) {
  const name = issue.path.join('.') || '(root)';
  if (!problems.has(name)) problems.set(name, issue.message);
}

console.error(`✖ web env invalid — ${problems.size} variable(s):`);
for (const [name, message] of problems) console.error(`  ${name}: ${message}`);
console.error('');
console.error(
  'Fix the value in the environment, not in the code: a missing variable is fine (it has a',
);
console.error('default); a present but malformed one is what this guard exists to stop.');
process.exit(1);
