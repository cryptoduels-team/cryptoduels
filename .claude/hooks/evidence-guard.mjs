#!/usr/bin/env node
// evidence-guard.mjs — PostToolUse hook for git commit
// Records test/build command evidence. Never crashes — all errors caught.

try {
  const { readFileSync, writeFileSync, existsSync, mkdirSync } = await import('fs');
  const { join, dirname } = await import('path');
  const { fileURLToPath } = await import('url');

  const __dirname = dirname(fileURLToPath(import.meta.url));

  // Read stdin
  let input = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  let data;
  try {
    data = JSON.parse(input);
  } catch {
    console.log(JSON.stringify({}));
    process.exit(0);
  }

  if (!data || typeof data !== 'object') {
    process.exit(0);
  }

  const command = data.tool_input?.command || '';

  // Test/build command patterns
  const TEST_PATTERNS = [
    /npx\s+hardhat\s+test/,
    /vitest/,
    /npm\s+(run\s+)?test/,
    /npm\s+run\s+build/,
    /npx\s+turbo\s+run\s+(test|build)/,
  ];

  const isTestCommand = TEST_PATTERNS.some((p) => p.test(command));

  if (!isTestCommand) {
    console.log(JSON.stringify({}));
    process.exit(0);
  }

  // Capture evidence — handle both tool_output and tool_response field names
  const toolOutput = data.tool_output || data.tool_response || {};
  const outputObj = typeof toolOutput === 'string' ? { stdout: toolOutput } : toolOutput;
  const evidence = {
    command: command.substring(0, 200),
    exit_code: outputObj.exit_code ?? -1,
    passed: (outputObj.exit_code ?? -1) === 0,
    timestamp: new Date().toISOString(),
    output_snippet: (outputObj.stdout || '').substring(0, 500),
  };

  // Persist to .claude/evidence.json relative to cwd
  const evidencePath = join(process.cwd(), '.claude', 'evidence.json');
  const dir = dirname(evidencePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  let entries = [];
  if (existsSync(evidencePath)) {
    try {
      entries = JSON.parse(readFileSync(evidencePath, 'utf8'));
    } catch {
      entries = [];
    }
  }

  // Keep last 50 entries
  entries.push(evidence);
  if (entries.length > 50) entries = entries.slice(-50);

  writeFileSync(evidencePath, JSON.stringify(entries, null, 2));

  const status = evidence.passed ? 'PASS' : 'FAIL';
  console.log(
    JSON.stringify({
      additionalContext: `Evidence Guard: ${command.substring(0, 80)} → ${status} (recorded at ${evidence.timestamp})`,
    }),
  );
} catch (err) {
  // Top-level catch: never crash, just output empty JSON
  try {
    console.log(JSON.stringify({}));
  } catch {
    // Even JSON.stringify could theoretically fail — just exit
  }
  process.exit(0);
}
