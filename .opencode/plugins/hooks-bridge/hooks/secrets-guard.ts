import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

const SECRETS_RULES: Rule[] = [
  // 1. Private key: 64 hex chars with 0x prefix, assigned to a key-like
  //    identifier (privateKey, PRIVATE_KEY, secretKey, key, mnemonic, pk).
  //    Context-sensitive so legitimate 32-byte hashes (bytes32 literals,
  //    keccak digests, CREATE3 salts, merkle roots) are not blocked.
  {
    pattern:
      /\b(?:(?:private|secret|signer|operator|wallet|deployer)_?key|key|mnemonic|pk)\b\s*[:=]\s*["']0x[0-9a-fA-F]{64}["']/i,
    action: 'deny',
    message: 'Private key detected in source code. Move to environment variables or secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 2. AWS Access Key
  {
    pattern: /(?<![A-Z0-9])AKIA[0-9A-Z]{16}(?![A-Z0-9])/,
    action: 'deny',
    message: 'AWS API key detected. Use IAM roles or environment variables.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 3. GitHub Personal Access Token
  {
    pattern: /ghp_[0-9a-zA-Z]{36}/,
    action: 'deny',
    message: 'GitHub token detected. Use GitHub Actions secrets or environment variables.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 4. Generic api_key / apiKey assignment
  {
    pattern: /(?:api_key|apiKey|apikey)\s*=\s*['"][^'"]+/i,
    action: 'deny',
    message: 'API key assignment detected. Use environment variables instead of hardcoded values.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 5. eval() with string concatenation
  {
    pattern: /eval\(\s*(?:\w+\s*\+|['"][^'"]*['"]\s*\+|`[^`]*\$\{)/,
    action: 'deny',
    message: 'eval() with dynamic content detected. This is a security risk — use safe alternatives.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 6. innerHTML with non-static content (variable, function call, or concatenation)
  {
    pattern: /innerHTML\s*(?:=\s*[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)/,
    action: 'deny',
    message: 'innerHTML with dynamic content detected. Use textContent or createElement for XSS prevention.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // Derived from alfred-dev v0.7.0 core/secrets.py (MIT) — see docs/NOTICE-alfred-dev.md
  // Pattern duplication vs output-secrets-scanner is deliberate: deny pre-edit on content vs warn post-bash on output, so the sets diverge by design (specific-before-generic order is semantic — matchString returns the first match).
  // 7. Anthropic API key — must precede the generic sk- rule (specific-before-generic)
  {
    pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/,
    action: 'deny',
    message: 'Anthropic API key detected. Use environment variables instead of hardcoded keys.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 8. Generic sk- prefixed key (OpenAI, Stripe, ...) — evaluated only after rule 7
  {
    pattern: /\bsk-[A-Za-z0-9]{20,}/,
    action: 'deny',
    message: 'sk- prefixed API key detected. Use environment variables instead of hardcoded provider keys.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 9. GitHub fine-grained PAT
  {
    pattern: /github_pat_[A-Za-z0-9_]{16,}/,
    action: 'deny',
    message: 'GitHub fine-grained token detected. Use GitHub Actions secrets or environment variables.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 10. Slack bot/user/app token (xox[baprs]- prefix)
  {
    pattern: /xox[baprs]-[A-Za-z0-9-]{10,}/,
    action: 'deny',
    message: 'Slack token detected. Use environment variables or a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 11. Google API key
  {
    pattern: /AIza[0-9A-Za-z_-]{35}/,
    action: 'deny',
    message: 'Google API key detected. Use environment variables or a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 12. SendGrid API key (SG.<key-id>.<secret>)
  {
    pattern: /SG\.[A-Za-z0-9_-]{16,64}\.[A-Za-z0-9_-]{16,64}/,
    action: 'deny',
    message: 'SendGrid API key detected. Use environment variables or a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 13. PEM private key block header
  {
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,
    action: 'deny',
    message: 'PEM private key block detected. Never commit private keys — use a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 14. Hardcoded JWT (three base64url segments, eyJ-prefixed header/payload)
  {
    pattern: /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/,
    action: 'deny',
    message: 'JWT token detected in source code. Issue tokens at runtime; never hardcode them.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 15. Connection string with embedded credentials (credential-bearing only, so
  //     local RPC URLs like http://127.0.0.1:8545 stay allowed)
  {
    pattern: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|rediss?|amqps?):\/\/[^/\s:@]+:[^/\s@]+@/,
    action: 'deny',
    message: 'Database connection string with embedded credentials detected. Use environment variables.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 16. Slack incoming webhook URL
  {
    pattern: /hooks\.slack\.com\/services\//,
    action: 'deny',
    message: 'Slack webhook URL detected. Use environment variables or a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 17. Discord webhook URL
  {
    pattern: /discord\.com\/api\/webhooks\/\d+\//,
    action: 'deny',
    message: 'Discord webhook URL detected. Use environment variables or a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },

  // 18. Heuristic: password/secret/credential identifier with a quoted literal value.
  //     Last — widest net, after all specific formats have claimed their matches.
  {
    pattern: /\b\w*(?:password|passwd|pwd|secret|credential)s?\w*\b\s*[:=]\s*["'][^"']{6,}["']/i,
    action: 'deny',
    message: 'Hardcoded password or credential detected. Use environment variables or a secrets manager.',
    fileFilter: (p) => !p.endsWith('.md'),
  },
];

function check(input: HookInput): HookResult {
  const target = input.content ?? '';
  if (!target) return { action: 'allow' };

  const result = matchString(target, SECRETS_RULES, input.filePath);
  return result ?? { action: 'allow' };
}

export const secretsGuardHook: HookConfig = {
  name: 'secrets-guard',
  events: ['pre-edit'],
  hook: check,
  isSecurityGuard: true,
};

registerHook(secretsGuardHook);

