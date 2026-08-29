import { readFile, writeFile } from 'node:fs/promises';
import { registerHook } from '../lib/registry';
import type { HookConfig, HookInput, HookResult } from '../types';

export const _COMMAND_PATTERNS = [
  /vitest/,
  /hardhat test/,
  /npm test/,
  /npm run build/,
  /turbo run test/,
  /turbo run build/,
];

export const _EVIDENCE_FILE = '.opencode/evidence.json';
const MAX_ENTRIES = 50;

interface EvidenceEntry {
  command: string;
  timestamp: string;
}

/** Read and parse evidence file (exported for test mocking) */
export async function _readEvidence(): Promise<EvidenceEntry[]> {
  try {
    const raw = await readFile(_EVIDENCE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Append entry and trim to MAX_ENTRIES (exported for test mocking) */
export async function _writeEvidence(entries: EvidenceEntry[]): Promise<void> {
  const trimmed = entries.slice(-MAX_ENTRIES);
  await writeFile(_EVIDENCE_FILE, JSON.stringify(trimmed, null, 2), 'utf-8');
}

export async function check(input: HookInput): Promise<HookResult> {
  const command = input.command ?? '';
  if (!command || !_COMMAND_PATTERNS.some((p) => p.test(command))) {
    return { action: 'allow' };
  }

  try {
    const entries = await _readEvidence();
    entries.push({ command, timestamp: new Date().toISOString() });
    await _writeEvidence(entries);
  } catch (err) {
    // All errors silently caught — fail-safe.
    // Log structurally for observability (engram daily-review fix).
    console.error(
      JSON.stringify({
        hook: 'evidence-guard',
        event: 'write_failed',
        detail: err instanceof Error ? err.message : String(err),
      }),
    );
  }

  return { action: 'allow' };
}

export const evidenceGuardHook: HookConfig = {
  name: 'evidence-guard',
  events: ['post-bash'],
  hook: check,
  timeout: 3000,
};

registerHook(evidenceGuardHook);
