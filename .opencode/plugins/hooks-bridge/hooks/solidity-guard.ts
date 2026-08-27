import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

const SOLIDITY_EXT = /\.sol$/i;
const MOCK_PATH = /[\\/]Mock/i;

const DENY_RULES: Rule[] = [
  // 1. Unlimited approve (MaxUint256)
  {
    pattern: /type\s*\(\s*uint256\s*\)\s*\.\s*max|MaxUint256/i,
    action: 'deny',
    message:
      'Unlimited USDC approval detected. Use exact approval amount — approve(spender, depositAmount).',
    fileFilter: (p) => SOLIDITY_EXT.test(p),
  },

  // 2. Math.random() as seed
  {
    pattern: /\bMath\s*\.\s*random\s*\(/,
    action: 'deny',
    message:
      'Math.random() detected. Use VRF (Verifiable Random Function) from Chainlink for on-chain randomness.',
    fileFilter: (p) => SOLIDITY_EXT.test(p),
  },

  // 3. block.timestamp / block.number as randomness
  {
    pattern:
      /\b(?:block\.timestamp|block\.number)\b[\s\S]{0,40}(?:random|seed|winner|%|mod)/i,
    action: 'deny',
    message:
      'block.timestamp/block.number used as randomness source. Always use VRF — timestamp/block are miner-influenceable.',
    fileFilter: (p) => SOLIDITY_EXT.test(p),
  },
];

const WARN_RULES: Rule[] = [
  // 4. BigInt divide-before-multiply: a * (b / c) loses precision
  {
    pattern: /\*\s*\(?\s*\w+\s*\/\s*\w+/,
    action: 'warn',
    message:
      'Division before multiplication detected. Multiply BEFORE dividing: (a * b) / c to avoid precision loss.',
    fileFilter: (p) => SOLIDITY_EXT.test(p),
  },
];

/** Check if a mock file is missing assertMockMode() */
function checkMockMode(content: string, filePath: string): HookResult | null {
  if (!MOCK_PATH.test(filePath)) return null;
  if (!SOLIDITY_EXT.test(filePath)) return null;
  if (/\bassertMockMode\s*\(/.test(content)) return null;
  return {
    action: 'warn',
    message:
      'Mock file without assertMockMode(). Add assertMockMode() at module scope — prevents mock data in production builds.',
  };
}

function check(input: HookInput): HookResult {
  const target = input.content ?? '';
  if (!target) return { action: 'allow' };

  const filePath = input.filePath ?? '';

  // Check deny rules first
  const denyResult = matchString(target, DENY_RULES, filePath);
  if (denyResult) return denyResult;

  // Check mock guard
  const mockResult = checkMockMode(target, filePath);
  if (mockResult) return mockResult;

  // Check warn rules
  const warnResult = matchString(target, WARN_RULES, filePath);
  return warnResult ?? { action: 'allow' };
}

export const solidityGuardHook: HookConfig = {
  name: 'solidity-guard',
  events: ['pre-edit', 'post-edit'],
  hook: check,
  // The deny rules guard against fund-loss (unlimited approvals, weak
  // randomness). An exception must fail closed, not silently allow the edit.
  isSecurityGuard: true,
};

registerHook(solidityGuardHook);

// Export for testing
export const _denyRules = DENY_RULES;
export const _warnRules = WARN_RULES;
export const _checkMockMode = checkMockMode;