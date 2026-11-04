/**
 * Tests for the project-level Pi hooks guard (`.pi/extensions/hooks-guard/index.ts`).
 *
 * A hook is an automation wired into execution (blocking a push to main, a
 * secret-bearing write, a destructive path), not knowledge. These tests pin the
 * guard contract; run via `pnpm test:hooks`.
 *
 * Keep this file inside the `hooks-guard/` directory. Pi auto-discovers every
 * `.pi/extensions/*.ts` as an extension and refuses to start when one of them
 * does not export a factory function, so a flat `hooks-guard.test.ts` beside the
 * guard would break extension loading for the whole repository.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import hooksGuard, {
  detectSecret,
  type ExtensionContext,
  findBlockedCommand,
  findBlockedWritePath,
  findHygieneWarnings,
  type PiExtensionApi,
  type ToolCallHandler,
} from './index.ts';

/* ------------------------------------------------------------------ */
/*  secrets-guard — content scan on write/edit                         */
/* ------------------------------------------------------------------ */

describe('detectSecret', () => {
  test('private key assigned to a key-like identifier', () => {
    const content = `const privateKey = "0x${'a'.repeat(64)}";`;
    assert.match(detectSecret(content, 'src/signer.ts') ?? '', /private key/i);
  });

  test('bare 64-hex hash is context-sensitive and stays allowed', () => {
    const content = `const merkleRoot = "0x${'b'.repeat(64)}";`;
    assert.equal(detectSecret(content, 'contracts/merkle.ts'), undefined);
  });

  test('AWS access key', () => {
    assert.match(detectSecret('aws_access = "AKIAIOSFODNN7EXAMPLE"', 'a.ts') ?? '', /AWS/);
  });

  test('GitHub tokens (classic and fine-grained)', () => {
    assert.notEqual(detectSecret(`token: ghp_${'a'.repeat(36)}`, 'a.ts'), undefined);
    assert.notEqual(detectSecret(`token: github_pat_${'a'.repeat(22)}`, 'a.ts'), undefined);
  });

  test('provider keys (anthropic, generic sk-, google, sendgrid)', () => {
    assert.notEqual(detectSecret(`sk-ant-${'a'.repeat(24)}`, 'a.ts'), undefined);
    assert.notEqual(detectSecret(`sk-${'a'.repeat(32)}`, 'a.ts'), undefined);
    assert.notEqual(detectSecret(`AIza${'a'.repeat(35)}`, 'a.ts'), undefined);
    assert.notEqual(detectSecret(`SG.${'a'.repeat(20)}.${'b'.repeat(20)}`, 'a.ts'), undefined);
  });

  test('slack tokens and webhooks, discord webhooks', () => {
    assert.notEqual(detectSecret(`xoxb-${'1'.repeat(12)}`, 'a.ts'), undefined);
    assert.notEqual(detectSecret('https://hooks.slack.com/services/T/B/X', 'a.ts'), undefined);
    assert.notEqual(detectSecret('https://discord.com/api/webhooks/123/abc', 'a.ts'), undefined);
  });

  test('PEM private key block', () => {
    assert.match(detectSecret('-----BEGIN RSA PRIVATE KEY-----', 'a.ts') ?? '', /PEM/);
  });

  test('hardcoded JWT', () => {
    const jwt = `eyJ${'a'.repeat(10)}.eyJ${'b'.repeat(10)}.${'c'.repeat(10)}`;
    assert.notEqual(detectSecret(jwt, 'a.ts'), undefined);
  });

  test('connection string with embedded credentials', () => {
    assert.notEqual(detectSecret('postgres://user:pw@localhost:5432/db', 'a.ts'), undefined);
  });

  test('hardcoded password/secret assignment', () => {
    assert.notEqual(detectSecret('password = "hunter2secret"', 'a.ts'), undefined);
  });

  test('dynamic eval and unsafe innerHTML', () => {
    assert.notEqual(detectSecret('eval("x" + userInput)', 'a.ts'), undefined);
    assert.notEqual(detectSecret('el.innerHTML = userInput', 'a.tsx'), undefined);
  });

  test('markdown documents are exempt (docs legitimately discuss keys)', () => {
    assert.equal(detectSecret(`token: ghp_${'a'.repeat(36)}`, 'docs/notes.md'), undefined);
  });

  test('clean source produces no finding', () => {
    assert.equal(
      detectSecret('export const add = (a: number, b: number): number => a + b;', 'a.ts'),
      undefined,
    );
  });
});

/* ------------------------------------------------------------------ */
/*  file-guard — path scan on write/edit                               */
/* ------------------------------------------------------------------ */

describe('findBlockedWritePath', () => {
  test('env files by basename, including absolute paths', () => {
    assert.notEqual(findBlockedWritePath('.env'), undefined);
    assert.notEqual(findBlockedWritePath('.env.local'), undefined);
    assert.notEqual(findBlockedWritePath('.env.production'), undefined);
    assert.notEqual(findBlockedWritePath('Y:/cryptoduels/.env'), undefined);
    assert.notEqual(findBlockedWritePath('Y:/cryptoduels/apps/web/.env.local'), undefined);
  });

  test('committed env templates stay writable (env-sync CI keeps them current)', () => {
    assert.equal(findBlockedWritePath('apps/web/.env.example'), undefined);
    assert.equal(findBlockedWritePath('apps/worker/.env.sample'), undefined);
    assert.equal(findBlockedWritePath('Y:/cryptoduels/contracts/.env.template'), undefined);
  });

  test('documentation about keys is not key material', () => {
    assert.equal(findBlockedWritePath('docs/private-key-rotation.md'), undefined);
    assert.notEqual(findBlockedWritePath('certs/private-key.pem'), undefined);
  });

  test('keys, keystores, deployment inputs and build artifacts', () => {
    assert.notEqual(findBlockedWritePath('certs/private-key.pem'), undefined);
    assert.notEqual(findBlockedWritePath('x/keystore/utc--0'), undefined);
    assert.notEqual(
      findBlockedWritePath('contracts/deployments/ronin/solcInputs/a.json'),
      undefined,
    );
    assert.notEqual(findBlockedWritePath('node_modules/pkg/index.js'), undefined);
    assert.notEqual(findBlockedWritePath('Y:/cryptoduels/node_modules/pkg/index.js'), undefined);
    assert.notEqual(findBlockedWritePath('apps/web/.next/server.js'), undefined);
    assert.notEqual(findBlockedWritePath('packages/shared/dist/index.js'), undefined);
    assert.notEqual(findBlockedWritePath('contracts/artifacts/X.json'), undefined);
    assert.notEqual(findBlockedWritePath('contracts/cache/x.json'), undefined);
  });

  test('lockfiles are generated and never hand-edited (any depth)', () => {
    assert.notEqual(findBlockedWritePath('pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedWritePath('Y:/cryptoduels/pnpm-lock.yaml'), undefined);
    // .deepsec/ is a separate workspace that ships its own pnpm-lock.yaml;
    // equally protected.  Y:/… absolute path exercises the backslash normalizer.
    assert.notEqual(findBlockedWritePath('.deepsec/pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedWritePath('apps/web/package-lock.json'), undefined);
    assert.notEqual(findBlockedWritePath('yarn.lock'), undefined);
    // pnpm's own config and the package manifests stay writable.
    assert.equal(findBlockedWritePath('pnpm-workspace.yaml'), undefined);
    assert.equal(findBlockedWritePath('apps/worker/package.json'), undefined);
    assert.equal(findBlockedWritePath('docs/pnpm-lockfile-guide.md'), undefined);
  });

  test('ordinary source files are allowed', () => {
    assert.equal(findBlockedWritePath('apps/worker/src/index.ts'), undefined);
    assert.equal(findBlockedWritePath('.pi/extensions/hooks-guard.ts'), undefined);
    assert.equal(findBlockedWritePath('.envrc.example'), undefined);
  });
});

/* ------------------------------------------------------------------ */
/*  git-conventions-guard — command scan on bash                       */
/* ------------------------------------------------------------------ */

describe('findBlockedCommand', () => {
  test('push to main/master is blocked in every common form', () => {
    assert.notEqual(findBlockedCommand('git push origin main'), undefined);
    assert.notEqual(findBlockedCommand('git push origin master'), undefined);
    assert.notEqual(findBlockedCommand('git push --force origin main'), undefined);
    assert.notEqual(findBlockedCommand('git push -u origin main'), undefined);
    assert.notEqual(findBlockedCommand('git push origin HEAD:main'), undefined);
    assert.notEqual(findBlockedCommand('git push origin main:refs/heads/main'), undefined);
  });

  test('force-push shorthand (+main) cannot slip past the guard', () => {
    assert.notEqual(findBlockedCommand('git push origin +main'), undefined);
    assert.notEqual(findBlockedCommand('git push origin +master'), undefined);
    assert.notEqual(findBlockedCommand('git push --force origin +main'), undefined);
  });

  test('chained commands are caught too (no anchoring bypass)', () => {
    assert.notEqual(findBlockedCommand('cd /y/cryptoduels && git push origin main'), undefined);
    assert.notEqual(findBlockedCommand('git status; git push origin main'), undefined);
  });

  test('feature branches and PR commands are allowed', () => {
    assert.equal(findBlockedCommand('git push origin feat/pi-hooks-port'), undefined);
    assert.equal(findBlockedCommand('git push'), undefined);
    assert.equal(findBlockedCommand('git push -u origin feature/main'), undefined);
    assert.equal(findBlockedCommand('git push origin main-fix'), undefined);
    assert.equal(findBlockedCommand('gh pr create --base main --head feat/x'), undefined);
  });

  test('npm/yarn are blocked in favour of pnpm', () => {
    assert.notEqual(findBlockedCommand('npm install'), undefined);
    assert.notEqual(findBlockedCommand('yarn add left-pad'), undefined);
    assert.notEqual(findBlockedCommand('npm run build'), undefined);
    assert.equal(findBlockedCommand('pnpm install'), undefined);
    assert.equal(findBlockedCommand('npx @cyfrin/aderyn --highs-only'), undefined);
  });

  test('shell mutations of a lockfile are blocked', () => {
    assert.notEqual(findBlockedCommand('echo "version: 9" > pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('cat fix.yaml >>pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('sed -i s/a/b/ pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('sed -i.bak s/a/b/ pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('perl -pi -e "s/a/b/" pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('cat fix.yaml | tee pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('cp /tmp/x.yaml pnpm-lock.yaml'), undefined);
    assert.notEqual(findBlockedCommand('mv /tmp/x.yaml package-lock.json'), undefined);
    assert.notEqual(findBlockedCommand('cd repo && node x.js > pnpm-lock.yaml 2>&1'), undefined);
    // Perlrun official example: -spi.orig is in-place with backup suffix.
    assert.notEqual(findBlockedCommand("perl -spi.orig -e 's/bar/baz/' pnpm-lock.yaml"), undefined);
    // fd-duplication: 2> is a real redirect to file (not fd dup).
    assert.notEqual(findBlockedCommand('node x.js 2>pnpm-lock.yaml'), undefined);
    // Bash §3.6.4: >&word without n redirects both streams when word is not digits/dash.
    assert.notEqual(findBlockedCommand('cmd >&pnpm-lock.yaml'), undefined);
  });

  test('adjacent fd-dup + redirect to lockfile (2>&1>file) is blocked', () => {
    // Bash §3.6: first >&1 dup fd1→fd2, then >file redirects stdout to file.
    // Leftmost match of old regex consumed 2>&1> as operator, leaving &1>file
    // which never matched → this was RED.
    assert.notEqual(findBlockedCommand('node x.js 2>&1>pnpm-lock.yaml'), undefined);
  });

  test('both-streams append (&>>) to lockfile is blocked', () => {
    // Bash §3.6: &>>file redirects both streams (append). This was RED.
    assert.notEqual(findBlockedCommand('cmd &>>pnpm-lock.yaml'), undefined);
  });

  test('quoted > inside argument is text, not a redirect', () => {
    // The > inside double-quotes is a literal character; should NOT block.
    assert.equal(findBlockedCommand('echo "done > pnpm-lock.yaml"'), undefined);
  });

  test('sed -fix is -f ix (read), not in-place', () => {
    // sed grammar: -f requires an argument, so -fix → -f ix (script file ix), NOT -i.
    // This was RED (false positive).
    assert.equal(findBlockedCommand('sed -fix pnpm-lock.yaml'), undefined);
  });

  test('reading or regenerating a lockfile stays allowed', () => {
    assert.equal(findBlockedCommand('pnpm install'), undefined);
    assert.equal(findBlockedCommand('pnpm install --frozen-lockfile'), undefined);
    assert.equal(findBlockedCommand('git add pnpm-lock.yaml'), undefined);
    assert.equal(findBlockedCommand('git diff --stat pnpm-lock.yaml'), undefined);
    assert.equal(findBlockedCommand('grep -n integrity pnpm-lock.yaml'), undefined);
    assert.equal(findBlockedCommand('pnpm install > install.log 2>&1'), undefined);
    assert.equal(findBlockedCommand('cp pnpm-lock.yaml /tmp/backup'), undefined);
  });

  test('sed -n 1,5p (read-only) stays allowed', () => {
    assert.equal(findBlockedCommand("sed -n '1,5p' pnpm-lock.yaml"), undefined);
  });

  test('perl -lne (cluster = -l -n -e, reads stdin) stays allowed', () => {
    // perlrun: -l optional numeric, cluster continues; -n; -e needs next token.
    assert.equal(findBlockedCommand("perl -lne 's/x/y/' pnpm-lock.yaml"), undefined);
  });

  test('perl -Ilib -pe (I takes next token, -pe in-place but no file arg) allowed', () => {
    // -I lib consumed; -p -e code → no file arg for perl, just stdin pipe.
    assert.equal(findBlockedCommand("perl -Ilib -pe 's/x/y/' pnpm-lock.yaml"), undefined);
  });

  test('perl -e only (no -i) stays allowed', () => {
    assert.equal(findBlockedCommand("perl -e 'print' pnpm-lock.yaml"), undefined);
  });

  test('sed -efix -i — requiredArg ATTACHED branch bug fix', () => {
    // sed grammar: -e requires an argument (rest of token), then -i is standalone.
    // Bug: hasInPlaceSwitch requiredArg ATTACHED returned false immediately,
    // aborting the entire scan so -i was never reached.
    assert.notEqual(findBlockedCommand("sed -efix -i 's/a/b/' pnpm-lock.yaml"), undefined);
  });

  test('two redirects to different targets in one segment', () => {
    // `cmd > /dev/null > pnpm-lock.yaml`: both > operators open files.
    // Bug: scanRedirect evaluated only the LAST > and used indexOf to find
    // the next-token index, which is wrong for duplicate tokens.
    assert.notEqual(findBlockedCommand('cmd > /dev/null > pnpm-lock.yaml'), undefined);
  });

  test('two operators inside one token', () => {
    // `cmd >pnpm-lock.yaml>/dev/null`: first > truncates the lockfile.
    // Bug: only the last operator of a token was classified.
    assert.notEqual(findBlockedCommand('cmd >pnpm-lock.yaml>/dev/null'), undefined);
  });

  test('regression: sed -Ei (clustered -E -i) blocks', () => {
    assert.notEqual(findBlockedCommand("sed -Ei 's/a/b/' pnpm-lock.yaml"), undefined);
  });

  test('regression: sed -iE (in-place with suffix E) blocks', () => {
    assert.notEqual(findBlockedCommand("sed -iE 's/a/b/' pnpm-lock.yaml"), undefined);
  });

  test('plain fd-dup 2>&1 is not a file write', () => {
    // Bash §3.6: >&word where word is digits → fd dup, not a path.
    assert.equal(findBlockedCommand('node x.js 2>&1'), undefined);
  });

  test('fd-dup with non-digit target is a bash error — no write', () => {
    // Bash §3.6.4/§3.6.8: >&nonDigits is a syntax error, no write happens.
    assert.equal(findBlockedCommand('node x.js 2>&pnpm-lock.yaml'), undefined);
  });

  test('unrelated commands are allowed', () => {
    assert.equal(findBlockedCommand('git commit -m "feat: x"'), undefined);
    assert.equal(findBlockedCommand('pnpm vitest run'), undefined);
  });

  // ---- tokenizer splits on ANY whitespace (tabs included), not just spaces ----
  test('tab-separated sed command on a lockfile is blocked', () => {
    // Tab-separated tokens; if tokenizer only splits on space, this becomes
    // one giant token and never dispatches. Must be BLOCKED.
    assert.notEqual(findBlockedCommand("sed\t-i\t's/a/b/'\tpnpm-lock.yaml"), undefined);
  });

  test('tab-separated git reader on a lockfile stays allowed', () => {
    // Reading a lockfile with tab separators must stay allowed.
    assert.equal(findBlockedCommand('git\tdiff\tpnpm-lock.yaml'), undefined);
  });

  // ---- bare operator with no inline target resolves from the next token ----
  test('bare operator after an earlier operator resolves from the next token', () => {
    // `cmd a>b>> pnpm-lock.yaml` — the bare >> has no inline target;
    // the original code used tokens[tokenIndex + j + 1] which for j=1
    // resolves to undefined instead of the actual next token.
    assert.notEqual(findBlockedCommand('cmd a>b>> pnpm-lock.yaml'), undefined);
  });

  test('force-clobber >| on a lockfile is blocked', () => {
    // `cmd >| pnpm-lock.yaml` — force-clobber `>|` operator consumes `|`,
    // bare target = next token (pnpm-lock.yaml). Must be BLOCKED.
    const result = findBlockedCommand('cmd >| pnpm-lock.yaml');
    assert.notEqual(result, undefined);
    assert.ok(typeof result === 'string' && /pnpm install/.test(result));
  });

  test('append-clobber >>| on a lockfile is blocked', () => {
    // `cmd >>| pnpm-lock.yaml` — append-clobber operand is exactly `|`,
    // which dispatches through the same bare-target path as `>|`.
    const result = findBlockedCommand('cmd >>| pnpm-lock.yaml');
    assert.notEqual(result, undefined);
    assert.ok(typeof result === 'string' && /pnpm install/.test(result));
  });
});

/* ------------------------------------------------------------------ */
/*  code-hygiene — advisory warnings only                              */
/* ------------------------------------------------------------------ */

describe('findBlockedCommand — secret paths read through bash', () => {
  // Layer 2's read deny-list only covers the `read` tool. A bash command that
  // prints the same file bypassed it entirely; measured: `cat .env` passed.
  test('readers of a secret file are blocked', () => {
    for (const command of [
      'cat .env',
      'cat ./.env',
      'head -n 5 .env.local',
      'tail .env',
      'less .env.production',
      'more .env',
      'grep SECRET .env',
      'awk "{print}" .env',
      'base64 .env',
      'xxd .env',
      'strings .env',
      'od -c .env',
      'cp .env /tmp/leak',
      'cat apps/worker/.env',
      'cat /y/cryptoduels/.env',
      'source .env',
      '. .env',
      'cat ~/.ssh/id_rsa',
      'cat .aws/credentials',
      'cat config/prod.pem',
      'cat deploy.key',
    ]) {
      assert.notEqual(findBlockedCommand(command), undefined, command);
    }
  });

  test('chained and piped reads are caught', () => {
    assert.notEqual(findBlockedCommand('cd /y/cryptoduels && cat .env'), undefined);
    assert.notEqual(findBlockedCommand('cat .env | head -1'), undefined);
    assert.notEqual(findBlockedCommand('echo ok; cat .env'), undefined);
  });

  test('templates and documentation stay readable', () => {
    // Committed on purpose: env-sync CI keeps them current, and docs quote them.
    for (const command of [
      'cat .env.example',
      'cat .env.sample',
      'cat .env.template',
      'cat docs/security/threat-model.md',
      'rg "cat .env" docs/',
      'git diff .env.example',
    ]) {
      assert.equal(findBlockedCommand(command), undefined, command);
    }
  });

  test('commands that do not read content stay allowed', () => {
    for (const command of ['ls -la', 'git status', 'pnpm install', 'echo .env']) {
      assert.equal(findBlockedCommand(command), undefined, command);
    }
  });
});

describe('findBlockedCommand — creating a secret file is not reading one', () => {
  test('copying the template into place is allowed', () => {
    // Standard setup: the source is a committed template, so no secret is read.
    assert.equal(findBlockedCommand('cp .env.example .env'), undefined);
    assert.equal(findBlockedCommand('cp .env.sample .env.local'), undefined);
  });

  test('redirecting into a secret file is allowed', () => {
    // The token is a destination, not a source; writing is the write tool's job.
    assert.equal(findBlockedCommand('cat .env.example > .env'), undefined);
    assert.equal(findBlockedCommand('echo "FOO=1" >> .env'), undefined);
  });

  test('copying a real secret out is still blocked', () => {
    assert.notEqual(findBlockedCommand('cp .env /tmp/leak'), undefined);
    assert.notEqual(findBlockedCommand('cp .env .env.backup'), undefined);
  });
});

describe('findHygieneWarnings', () => {
  test('console.log and debugger warn; console.error does not', () => {
    assert.equal(findHygieneWarnings('console.log("x");', 'a.ts').length, 1);
    assert.equal(findHygieneWarnings('debugger;', 'a.ts').length, 1);
    assert.equal(findHygieneWarnings('console.error("x");', 'a.ts').length, 0);
  });

  test('forwardRef warns on React files', () => {
    assert.equal(findHygieneWarnings('const C = forwardRef(render);', 'a.tsx').length, 1);
  });

  test('TODO without an issue reference warns, with one does not', () => {
    assert.equal(findHygieneWarnings('// TODO: revisit', 'a.ts').length, 1);
    assert.equal(findHygieneWarnings('// TODO(#123): revisit', 'a.ts').length, 0);
  });

  test('files above 400 lines warn (AGENTS.md convention)', () => {
    const long = Array.from({ length: 401 }, (_, i) => `const v${i} = ${i};`).join('\n');
    assert.equal(findHygieneWarnings(long, 'a.ts').length, 1);
    assert.equal(findHygieneWarnings('const a = 1;', 'a.ts').length, 0);
  });

  test('markdown and test files are exempt', () => {
    assert.equal(findHygieneWarnings('console.log("x");', 'docs/a.md').length, 0);
    assert.equal(findHygieneWarnings('console.log("x");', 'a.test.ts').length, 0);
  });
});

/* ------------------------------------------------------------------ */
/*  wiring — the extension registers one tool_call handler             */
/* ------------------------------------------------------------------ */

function harness() {
  const handlers: ToolCallHandler[] = [];
  const notifications: string[] = [];
  const pi: PiExtensionApi = {
    on: (eventName, handler) => {
      assert.equal(eventName, 'tool_call');
      handlers.push(handler);
    },
  };
  hooksGuard(pi);
  const ctx: ExtensionContext = {
    hasUI: true,
    ui: {
      notify: (message: string) => {
        notifications.push(message);
      },
    },
  };
  return { handlers, notifications, ctx };
}

describe('extension wiring', () => {
  test('registers exactly one tool_call handler', () => {
    const { handlers } = harness();
    assert.equal(handlers.length, 1);
  });

  test('blocks a push to main', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'git push origin main' } },
      ctx,
    );
    assert.equal(result?.block, true);
  });

  test('blocks a recursive grep and names the alternatives', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'grep -rn createDuelIntent .' } },
      ctx,
    );
    assert.equal(result?.block, true);
    assert.match(String(result?.reason), /tgrep/);
  });

  test('leaves rg, git grep and a piped grep alone', async () => {
    const { handlers, ctx } = harness();
    for (const command of ['rg -n x', 'git grep -n x', 'echo x | grep x']) {
      const result = await handlers[0]?.({ toolName: 'bash', input: { command } }, ctx);
      assert.equal(result?.block, undefined, command);
    }
  });

  test('blocks a write to .env', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'write', input: { path: '.env', content: 'A=1' } },
      ctx,
    );
    assert.equal(result?.block, true);
  });

  test('blocks a hand edit of the lockfile', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      {
        toolName: 'edit',
        input: {
          path: 'pnpm-lock.yaml',
          edits: [{ oldText: 'version: 9', newText: 'version: 10' }],
        },
      },
      ctx,
    );
    assert.equal(result?.block, true);
    assert.match(result?.reason ?? '', /pnpm install/);
  });

  test('blocks a shell redirection into the lockfile', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'echo hacked > pnpm-lock.yaml' } },
      ctx,
    );
    assert.equal(result?.block, true);
  });

  test('blocks a secret written through edit newText', async () => {
    const { handlers, ctx } = harness();
    const secret = `const k = "sk-${'a'.repeat(32)}";`;
    const result = await handlers[0]?.(
      { toolName: 'edit', input: { path: 'src/a.ts', edits: [{ oldText: 'x', newText: secret }] } },
      ctx,
    );
    assert.equal(result?.block, true);
  });

  test('allows a clean write and stays silent', async () => {
    const { handlers, notifications, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'write', input: { path: 'src/ok.ts', content: 'export const a = 1;' } },
      ctx,
    );
    assert.equal(result, undefined);
    assert.deepEqual(notifications, []);
  });

  test('warns (never blocks) on a hygiene violation', async () => {
    const { handlers, notifications, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'write', input: { path: 'src/a.ts', content: 'console.log("x");' } },
      ctx,
    );
    assert.equal(result, undefined);
    assert.equal(notifications.length, 1);
  });

  test('ignores tools it does not guard', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.({ toolName: 'read', input: { path: '.env' } }, ctx);
    assert.equal(result, undefined);
  });

  test('a broken warning channel warns instead of blocking the write', async () => {
    const { handlers } = harness();
    // The advisory scan runs after the security checks passed; if the delivery
    // channel throws, the valid write must still go through.
    const brokenCtx: ExtensionContext = {
      hasUI: true,
      ui: {
        notify: () => {
          throw new Error('notification channel down');
        },
      },
    };
    const result = await handlers[0]?.(
      { toolName: 'write', input: { path: 'src/a.ts', content: 'console.log("x");' } },
      brokenCtx,
    );
    assert.equal(result, undefined);
  });

  test('fails closed when a guard throws', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      {
        toolName: 'bash',
        input: {
          get command(): string {
            throw new Error('boom');
          },
        },
      },
      ctx,
    );
    assert.equal(result?.block, true);
  });
});

/* ------------------------------------------------------------------ */
/*  ECC-adapted guards — wiring (rules live in ecc-adapted-rules.ts)    */
/* ------------------------------------------------------------------ */

describe('ECC-adapted guard wiring', () => {
  test('blocks an edit of a lint config', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      {
        toolName: 'edit',
        input: { path: 'commitlint.config.js', edits: [{ oldText: 'a', newText: 'b' }] },
      },
      ctx,
    );
    assert.equal(result?.block, true);
    assert.match(result?.reason ?? '', /lint\/format config/);
  });

  test('blocks git commit --no-verify', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'git commit --no-verify -m "feat: x"' } },
      ctx,
    );
    assert.equal(result?.block, true);
  });

  test('blocks a core.hooksPath override', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'git -c core.hooksPath=/dev/null commit -m "x"' } },
      ctx,
    );
    assert.equal(result?.block, true);
  });

  test('destructive rm of an unread path is blocked, then allowed after a read', async () => {
    const { handlers, ctx } = harness();
    const blocked = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'rm -rf src/legacy' } },
      ctx,
    );
    assert.equal(blocked?.block, true);
    assert.match(blocked?.reason ?? '', /investigate first/);

    await handlers[0]?.({ toolName: 'read', input: { path: 'src/legacy/index.ts' } }, ctx);
    const allowed = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'rm -rf src/legacy' } },
      ctx,
    );
    assert.equal(allowed, undefined);
  });

  test('generated output dirs stay ungated for rm', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'rm -rf node_modules packages/shared/dist' } },
      ctx,
    );
    assert.equal(result, undefined);
  });

  test('git reset --hard without any session read is blocked', async () => {
    const { handlers, ctx } = harness();
    const result = await handlers[0]?.(
      { toolName: 'bash', input: { command: 'git reset --hard' } },
      ctx,
    );
    assert.equal(result?.block, true);
  });
});
