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
    pattern: /innerHTML\s*(?:=\s*(?:[a-zA-Z_$][\w$]*(?:\s*\([^)]*\))?|\+=\s*\S)|\+=\s*\S)/,
    action: 'deny',
    message: 'innerHTML with dynamic content detected. Use textContent or createElement for XSS prevention.',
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

