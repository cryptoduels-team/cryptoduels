import { registerHook } from '../lib/registry';
import { matchString, type Rule } from '../lib/patterns';
import type { HookConfig, HookInput, HookResult } from '../types';

// Hex color literal: #rgb, #rrggbb, #rrggbbaa
const HEX_RE = /#[\da-f]{3}(?:[\da-f]{3}(?:[\da-f]{2})?)?\b/i;

// Casino terminology
const CASINO_RE = /(?:casino|bet(?:t(?:ing|or|ed)?|s)?|gambl(?:e|ing|er)|wager(?:ing|ed|s)?|jackpot|roulette|slot\s*machine)\b/i;

const WARN_RULES: Rule[] = [
  {
    pattern: HEX_RE,
    action: 'warn',
    message:
      'Hex color literal detected. Use a design system token (var(--*) or @theme token) instead of raw hex.',
    fileFilter: (p) => /\.(tsx|ts)$/i.test(p),
  },
  {
    pattern: CASINO_RE,
    action: 'warn',
    message:
      'Casino terminology detected. Use duel/challenge/entry fee/prize pool instead.',
    fileFilter: (p) => !/\.md$/i.test(p) && !/docs[\\/]/i.test(p),
  },
];

function check(input: HookInput): HookResult {
  const target = input.content ?? '';
  if (!target) return { action: 'allow' };

  const warnResult = matchString(target, WARN_RULES, input.filePath);
  return warnResult ?? { action: 'allow' };
}

export const designTokensHook: HookConfig = {
  name: 'design-tokens',
  events: ['post-edit'],
  hook: check,
};

registerHook(designTokensHook);

// Export internals for testing
export const _warnRules = WARN_RULES;