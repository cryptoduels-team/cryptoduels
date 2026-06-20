import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

/**
 * Post-edit hook that warns when packages/shared files are modified.
 * Post-hooks NEVER block — always returns action: 'allow' with a message.
 */

function check(input: HookInput): HookResult {
  const filePath = input.filePath;
  if (!filePath) return { action: 'allow' };

  if (filePath.startsWith('packages/shared')) {
    return {
      action: 'allow',
      message: `SHARED TYPES CHANGED: ${filePath} — verify downstream consumers are updated.`,
    };
  }

  return { action: 'allow' };
}

export const sharedTypesChangeHook: HookConfig = {
  name: 'shared-types-change',
  events: ['post-edit'],
  hook: check,
};

registerHook(sharedTypesChangeHook);
