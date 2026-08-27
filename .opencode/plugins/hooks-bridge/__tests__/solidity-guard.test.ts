import { describe, it, expect } from 'vitest';
import { solidityGuardHook } from '../hooks/solidity-guard';
import type { HookInput } from '../types';

describe('solidity-guard', () => {
  // ── Happy paths ──────────────────────────────────────────

  it('allows clean Solidity code', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'pragma solidity ^0.8.0;\ncontract Test {}',
      filePath: 'contracts/Test.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('handles empty content gracefully', async () => {
    const input: HookInput = { tool: 'edit' };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('skips non-Solidity files', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'console.log("test");',
      filePath: 'src/app.ts',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  it('allows mock file with assertMockMode', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'assertMockMode();\nconst MOCK_USER = { id: 1 };',
      filePath: 'contracts/test/MockVault.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('allow');
  });

  // ── Deny: MaxUint256 / unlimited approve ────────────────

  it('denies type(uint256).max in approve', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'usdc.approve(spender, type(uint256).max);',
      filePath: 'contracts/Vault.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/approve|max|unlimited/i);
  });

  // ── Deny: Math.random as seed ────────────────────────────

  it('denies Math.random() in seed context', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'uint256 seed = uint256(Math.random() * 100);',
      filePath: 'contracts/Game.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/random|seed/i);
  });

  // ── Deny: block.timestamp/block.number as randomness ────

  it('denies block.timestamp used as randomness', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'uint256 rand = uint256(block.timestamp) % 100;',
      filePath: 'contracts/Game.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('deny');
    expect(result?.message).toMatch(/timestamp|block/i);
  });

  it('denies block.number as randomness', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'uint256 winner = block.number % players.length;',
      filePath: 'contracts/Game.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('deny');
  });

  // ── Fail-closed: fund-loss denials must not fail open on exception ──

  it('is a security guard (fail-closed on exception)', () => {
    expect(solidityGuardHook.isSecurityGuard).toBe(true);
  });

  // ── Warn: BigInt divide-before-multiply ─────────────────

  it('warns on BigInt divide before multiply', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'uint256 fee = amount * (feeBps / 10000);',
      filePath: 'contracts/Vault.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/divide|math|precision/i);
  });

  // ── Warn: Mock without assertMockMode ───────────────────

  it('warns on mock file without assertMockMode', async () => {
    const input: HookInput = {
      tool: 'edit',
      content: 'contract MockVault { function foo() {} }',
      filePath: 'contracts/test/MockVault.sol',
    };
    const result = await solidityGuardHook.hook(input);
    expect(result?.action).toBe('warn');
    expect(result?.message).toMatch(/mock|assertMockMode/i);
  });
});