#!/usr/bin/env node
// dependency-watch.mjs — PostToolUse hook for package.json edits
// Warns about new dependencies in a crypto project. Never crashes.

try {
  const { readFileSync, existsSync } = await import('fs');

  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  let data;
  try {
    data = JSON.parse(input || '{}');
  } catch {
    console.log(JSON.stringify({}));
    process.exit(0);
  }

  if (!data || typeof data !== 'object') {
    process.exit(0);
  }

  const filePath = data.tool_input?.file_path || '';

  // Only care about package.json files
  if (!filePath.endsWith('package.json')) {
    console.log(JSON.stringify({}));
    process.exit(0);
  }

  // Try to read the current (already-written) package.json to list deps
  let depInfo = '';
  try {
    if (existsSync(filePath)) {
      const pkg = JSON.parse(readFileSync(filePath, 'utf8'));
      const deps = Object.keys(pkg.dependencies || {});
      const devDeps = Object.keys(pkg.devDependencies || {});
      const depSample =
        deps.length > 5 ? deps.slice(-5).join(', ') + '...' : deps.join(', ') || '(none)';
      const devSample =
        devDeps.length > 5 ? devDeps.slice(-5).join(', ') + '...' : devDeps.join(', ') || '(none)';
      depInfo = `\nCurrent deps (${deps.length}): ${depSample}`;
      depInfo += `\nCurrent devDeps (${devDeps.length}): ${devSample}`;
    }
  } catch {
    // Ignore parse errors — file may be mid-write or malformed
  }

  // Normalize path for display
  const relativePath = filePath
    .replace(/\\/g, '/')
    .replace(/^.*\/(apps|packages|contracts)\//, '$1/')
    .replace(/^.*\/\.claude\//, '.claude/');

  console.log(
    JSON.stringify({
      additionalContext: `DEPENDENCY WATCH: ${relativePath} modified.${depInfo}\nReview new dependencies for supply chain risk. Each new dep in a crypto project is an attack surface.`,
    }),
  );
} catch (err) {
  // Top-level catch: never crash
  try {
    console.log(JSON.stringify({}));
  } catch {
    // fallthrough
  }
  process.exit(0);
}
