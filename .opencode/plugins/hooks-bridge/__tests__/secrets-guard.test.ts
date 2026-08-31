import { describe, it, expect } from 'vitest';
import { secretsGuardHook } from '../hooks/secrets-guard';
import type { HookInput } from '../types';

describe('secrets-guard', () => {
  it('denies private key (0x + 64 hex chars)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const key = "0x4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c08";',
      filePath: 'src/config.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/private|secret/i);
  });

  // ── Regression (review/hooks-enterprise-2026-08-01 R1): ──
  // A bare /0x[0-9a-fA-F]{64}/ deny pattern matches legitimate 32-byte
  // hashes (keccak256 digests, bytes32 literals, CREATE3 salts, merkle
  // roots) that are common in Solidity contracts and deploy scripts.
  // Distinguish a private key by context: an assignment/argument to a
  // key-like identifier, not any 64-hex literal.

  it('allows a keccak256 bytes32 literal in Solidity', async () => {
    const input: HookInput = {
      tool: 'edit',
      content:
        'bytes32 constant DOMAIN_SEPARATOR = 0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef;',
      filePath: 'contracts/src/CryptoDuelsVault.sol',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('allows a CREATE3 salt constant in deploy script', async () => {
    const input: HookInput = {
      tool: 'edit',
      content:
        'const SALT = "0x0000000000000000000000000000000000000000000000000000000000000001";',
      filePath: 'contracts/deploy/00_deploy.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('denies private key assigned to a key-like identifier', async () => {
    const input: HookInput = {
      tool: 'edit',
      content:
        'const privateKey = "0x4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c0883a694029b7bb5ea4c08";',
      filePath: 'src/config.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  it('denies AWS API key (AKIA...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const awsKey = "AKIAIOSFODNN7EXAMPLE";',
      filePath: 'src/aws.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/api key/i);
  });

  it('denies GitHub token (ghp_...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const token = "ghp_123456789012345678901234567890123456";',
      filePath: 'src/github.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/token|api key/i);
  });

  it('denies eval() with string concatenation', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'eval("alert(" + userInput + ")");',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/eval/i);
  });

  it('denies eval() with template literal', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'eval(`alert(${userInput})`);',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/eval/i);
  });

  it('denies innerHTML with variable assignment', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = userContent;',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML/i);
  });

  it('allows innerHTML with static string literal', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = "<p>Hello</p>";',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('allows eval() with static string only', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'eval("2 + 2");',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });

  it('allows clean code without secrets', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'const greeting = "hello world";\nexport function hello() { return greeting; }',
      filePath: 'src/app.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty content gracefully', async () => {
    const input: HookInput = { tool: 'edit' };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── #908: innerHTML without terminator or with member access (deny) ──

  it('denies innerHTML = with variable but no terminator (no semicolon)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = dynamicContent',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });

  it('denies innerHTML = obj.prop', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = obj.prop',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });

  it('denies innerHTML = arr[0]', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = arr[0]',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });

  it('denies innerHTML = fn()', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'element.innerHTML = fn()',
      filePath: 'src/components/Box.tsx',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/innerHTML|xss/i);
  });
});

// ── P7 (TDD RED): patterns ported from alfred-dev core/secrets.py (MIT) ──
// One test per alfred-dev SECRET_PATTERNS entry missing from this guard.
// Assertions target the hook's observable verdict (deny + identifying
// message), never its internal regexes. Fixtures use provider-documented
// public formats only — they are placeholders, not real credentials.
describe('secrets-guard (alfred-dev ported patterns)', () => {
  it('denies Anthropic API key (sk-ant-...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor
      content: 'const anthropicKey = "sk-ant-api03-AbCdEf1234567890AbCdEf1234567890";',
      filePath: 'src/llm/anthropic-client.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/anthropic/i);
  });

  it('denies generic sk- API key (OpenAI, Stripe, ...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor
      content: 'const openaiKey = "sk-Ab3dEf9hIj1kL2mN3oP4qR5sT6uV7wX8yZ9aB0cD1eF2gH3i";',
      filePath: 'src/llm/openai-client.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/sk-|openai|api key/i);
  });

  it('denies GitHub fine-grained PAT (github_pat_...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor
      content:
        'const githubFineGrainedToken = "github_pat_11ABCDEFG0abCdEfGh1234567890AbCdEfGh1234567890AbCdEfGh1234";',
      filePath: 'src/ci/github-client.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/github/i);
  });

  it('denies Slack bot token (xoxb-...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor
      content: 'const slackBotToken = "xoxb-987654321098-1234567890123-aBcDeFgHiJkLmNoPqRsTuV";',
      filePath: 'src/notifications/slack.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/slack/i);
  });

  it('denies Google API key (AIza...)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor
      content: 'const googleKey = "AIzaSyD1234567890abcdefghijklmnopqrstuv";',
      filePath: 'src/maps/google-maps.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/google/i);
  });

  it('denies SendGrid API key (SG.x.y)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor
      content: 'const sendgridKey = "SG.aBcDeFgHiJkLmNoPqRsTuV.aBcDeFgHiJkLmNoPqRsTuVwXyZ1234";',
      filePath: 'src/email/sendgrid.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/sendgrid/i);
  });

  it('denies PEM private key block', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor (cabecera PEM)
      content: [
        '-----BEGIN PRIVATE KEY-----',
        'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQ7xKp2d',
        '-----END PRIVATE KEY-----',
      ].join('\n'),
      filePath: 'src/server/deploy-key.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/private key/i);
  });

  it('denies hardcoded JWT (three eyJ... segments)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor (ejemplo de jwt.io)
      content:
        'const sessionJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gU25vdyIsImlhdCI6MTUxNjIzOTAyMn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";',
      filePath: 'src/auth/session.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/jwt|token/i);
  });

  it('denies connection string with embedded credentials', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor (postgresql URI)
      content: 'const databaseUrl = "postgres://duel_rw:Kx7pQ2vL9mNz4Rt8@db.internal.example.com:5432/duels";',
      filePath: 'src/db/pool.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/connection|postgres|database/i);
  });

  it('denies Slack webhook URL', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor (placeholder T/B/secret)
      content:
        'const slackAlertsWebhook = "https://hooks.slack.com/services/T01234567/B01234567/xYz123AbC456dEf789gHi012";',
      filePath: 'src/notifications/alerts.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/slack/i);
  });

  it('denies Discord webhook URL', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor (snowflake + token placeholder)
      content:
        'const discordModLogWebhook = "https://discord.com/api/webhooks/1234567890123456789/xYz123AbC456dEf789gHi012jKl345mNo678pQr901sTu234vWx";',
      filePath: 'src/notifications/discord.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/discord/i);
  });

  it('denies hardcoded password assignment (alfred HARDCODED_CREDENTIAL identifiers)', async () => {
    const input: HookInput = {
      tool: 'edit',
      // fixture: formato público documentado por el proveedor (asignación literal)
      content: 'const dbPassword = "Sup3rS3cretAdminPass!";',
      filePath: 'src/db/admin.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/password|credential|secret/i);
  });

  // Regression: the ported patterns must not flag legitimate 32-byte values
  // (keccak digests, bytes32 literals, CREATE3 salts) or local RPC URLs.
  // This test passes with the current guard and must keep passing once the
  // alfred-dev patterns are added.
  it('allows legitimate Solidity/Hardhat content (bytes32 literals, CREATE3 salts)', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: [
        'import { HardhatRuntimeEnvironment } from "hardhat/types";',
        '',
        '// CREATE3 deterministic deployment: salt derived from the resolver proxy address.',
        'const SALT = "0x49e4a7e1f1e6f1d0a3c7e4a7e1f1e6f1d0a3c7b2d5f8a1c4e7f0b3d6a9c2f5b8";',
        'const DEPLOYER = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";',
        'const CONTRACT_SOURCE = [',
        '  "bytes32 public constant DOMAIN_TYPEHASH ="',
        '    " keccak256(\\"EIP712Domain(string name,uint256 chainId)\\");",',
        '].join("\\n");',
        'module.exports = { networks: { hardhat: { url: "http://127.0.0.1:8545" } } };',
      ].join('\n'),
      filePath: 'contracts/deploy/00_deploy.ts',
    };
    const result = await secretsGuardHook.hook(input);
    expect(result?.action).not.toBe('deny');
  });
});