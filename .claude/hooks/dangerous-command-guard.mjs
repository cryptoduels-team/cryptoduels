#!/usr/bin/env node

const DANGEROUS_PATTERNS = [
  // Git destructive
  {
    pattern: /git\s+push\s+.*--force(?!-with-lease)/,
    reason: 'Force push blocked — use --force-with-lease if needed',
  },
  {
    pattern: /git\s+push\s+[^\n]*(?<![/\w-])(main|master)(?![/\w-])/,
    reason: 'Direct push to main/master blocked — use a feature branch',
  },
  { pattern: /git\s+reset\s+--hard/, reason: 'Hard reset blocked — may lose uncommitted work' },
  {
    pattern: /git\s+clean\s+-[a-z]*f/,
    reason: 'git clean -f blocked — may delete untracked files',
  },
  {
    pattern: /git\s+branch\s+-D/,
    reason: 'Force branch delete blocked — verify branch is merged first',
  },

  // File system destructive
  { pattern: /rm\s+-[a-z]*r[a-z]*f?\s+[/~]/, reason: 'Recursive delete from root/home blocked' },
  {
    pattern: /rm\s+-[a-z]*f[a-z]*r?\s+[/~]/,
    reason: 'Force recursive delete from root/home blocked',
  },

  // Database destructive
  {
    pattern: /DROP\s+(TABLE|DATABASE)/i,
    reason: 'DROP TABLE/DATABASE blocked — requires explicit confirmation',
  },
  {
    pattern: /TRUNCATE\s+TABLE/i,
    reason: 'TRUNCATE TABLE blocked — requires explicit confirmation',
  },

  // Blockchain destructive (CryptoDuels-specific)
  {
    pattern: /hardhat\s+deploy\s+.*--network\s+mainnet/,
    reason:
      'Mainnet deploy blocked — requires explicit confirmation. Use --network saigon for testnet',
  },
  {
    pattern: /hardhat\s+deploy\s+.*--network\s+ronin/,
    reason:
      'Mainnet deploy blocked — requires explicit confirmation. Use --network saigon for testnet',
  },

  // npm destructive
  { pattern: /npm\s+publish/, reason: 'npm publish blocked — requires explicit confirmation' },
];

let input = '';

try {
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    input += chunk;
  }
} catch {
  // If stdin fails, output no opinion and exit
  console.log(JSON.stringify({}));
  process.exit(0);
}

let data;
try {
  data = JSON.parse(input);
} catch {
  // Malformed JSON — no opinion
  console.log(JSON.stringify({}));
  process.exit(0);
}

const command = data?.tool_input?.command || '';

/**
 * Strip heredoc blocks and commit message bodies from a command string
 * so that dangerous-looking text inside data/messages does not trigger
 * false positives.
 *
 * Strips:
 *   - $(cat <<'EOF' ... EOF\n) blocks (and variants: <<EOF, <<'HEREDOC', etc.)
 *   - The quoted message body after `git commit -m`
 */
function stripSafeContent(cmd) {
  // Remove heredoc blocks: $(cat <<'EOF' ... EOF\n)
  let stripped = cmd.replace(/\$\(cat\s+<<'?\w+'?\n[\s\S]*?\n\w+\n?\s*\)/g, '""');

  // Remove content after git commit -m (the message itself is data, not a command)
  stripped = stripped.replace(/(git\s+commit\s+-m\s+)"[^"]*"/g, '$1""');
  stripped = stripped.replace(/(git\s+commit\s+-m\s+)'[^']*'/g, "$1''");

  return stripped;
}

const commandToCheck = stripSafeContent(command);

for (const { pattern, reason } of DANGEROUS_PATTERNS) {
  if (pattern.test(commandToCheck)) {
    console.log(
      JSON.stringify({
        decision: 'block',
        reason: `DANGEROUS COMMAND GUARD: ${reason}\nCommand: ${command.substring(0, 100)}`,
      }),
    );
    process.exit(0);
  }
}

// Not dangerous — no opinion
console.log(JSON.stringify({}));
