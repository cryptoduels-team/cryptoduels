import { describe, it, expect } from 'vitest';
import { designTokensHook } from '../hooks/design-tokens';
import type { HookInput } from '../types';

describe('design-tokens', () => {
  // ── Happy paths ──────────────────────────────────────────

  it('allows clean code without hex literals', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'const color = "var(--primary)";\n<button className="bg-primary">OK</button>',
      filePath: 'src/components/Button.tsx',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty content gracefully', async () => {
    const input: HookInput = { tool: 'write' };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows hex in .md files', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'The primary color is #ff0000 and secondary is #00ff00.',
      filePath: 'docs/styling.md',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows hex in non-tsx/ts files', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'COLOR_MAIN: #ff0000',
      filePath: 'src/styles/tokens.css',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Warn: hex color literals ────────────────────────────

  it('warns on hex in Tailwind arbitrary value', async () => {
    const input: HookInput = {
      tool: 'write',
      content: '<div className="bg-[#ff0000] p-4">Hello</div>',
      filePath: 'src/components/Card.tsx',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/hex|color|literal|token/i);
  });

  it('warns on hex in inline style', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'style={{ color: "#333" }}',
      filePath: 'src/components/Text.tsx',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/hex|color|literal|token/i);
  });

  it('warns on short hex (#fff)', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'const bg = "#fff";',
      filePath: 'src/utils/theme.ts',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('warn');
  });

  // ── Warn: casino terminology ────────────────────────────

  it('warns on "bet" in source code', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'const amount = calculateBet(playerId);',
      filePath: 'src/games/engine.ts',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/casino|bet|gamble|wager/i);
  });

  it('warns on "jackpot" in source code', async () => {
    const input: HookInput = {
      tool: 'write',
      content: 'if (score > 1000) emitJackpot();',
      filePath: 'src/games/engine.ts',
    };
    const result = await designTokensHook.hook(input);
    expect(result?.action).toBe('warn');
  });
});