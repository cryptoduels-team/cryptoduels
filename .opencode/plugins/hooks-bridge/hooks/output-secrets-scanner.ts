import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

// Pattern duplication vs secrets-guard is deliberate: this scanner warns post-bash on command output (no fileFilter, bare 0x64-hex) while the guard denies pre-edit on file content — sharing regexes would couple divergent semantics.
export const _OUTPUT_SECRETS_RULES: Rule[] = [
  // 1. OpenAI key: sk- followed by 32+ alphanumeric chars
  {
    pattern: /sk-[a-zA-Z0-9]{32,}/,
    action: 'warn',
    message: 'OpenAI API key detected in command output. Never print API keys.',
  },

  // 2. Anthropic key: sk-ant- followed by 32+ alphanumeric chars
  {
    pattern: /sk-ant-[a-zA-Z0-9]{32,}/,
    action: 'warn',
    message: 'Anthropic API key detected in command output. Never print API keys.',
  },

  // 3. AWS Access Key: AKIA followed by 16 uppercase alphanumeric chars
  {
    pattern: /AKIA[0-9A-Z]{16}/,
    action: 'warn',
    message: 'AWS Access Key detected in command output. Never print AWS credentials.',
  },

  // 4. GitHub PAT: ghp_ followed by 36 alphanumeric chars
  {
    pattern: /ghp_[a-zA-Z0-9]{36}/,
    action: 'warn',
    message: 'GitHub token detected in command output. Never print GitHub tokens.',
  },

  // 5. Private key: 0x followed by 64 hex chars
  {
    pattern: /0x[0-9a-fA-F]{64}/,
    action: 'warn',
    message: 'Private key detected in command output. Never print private keys.',
  },

  // 6. JWT: three base64url segments separated by dots
  {
    pattern: /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+/,
    action: 'warn',
    message: 'JWT token detected in command output. Never print JWTs.',
  },
];

function check(input: HookInput): HookResult {
  const output = input.commandOutput;
  if (!output) return { action: 'allow' };

  const result = matchString(output, _OUTPUT_SECRETS_RULES);
  return result ?? { action: 'allow' };
}

export const outputSecretsScannerHook: HookConfig = {
  name: 'output-secrets-scanner',
  events: ['post-bash'],
  hook: check,
};

registerHook(outputSecretsScannerHook);
