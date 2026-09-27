/**
 * Verify the on-chain deployment ledger against the Saigon RPC.
 *
 * The implementation address in the proxy can change without the proxy
 * address changing, so a stale `CryptoDuelsVault_Implementation.json` is
 * invisible unless something reads the ERC-1967 implementation slot on-chain.
 * This script was created 2026-09-27 because the record fell five weeks
 * behind the live contract and nothing noticed.
 *
 * The ERC-1967 implementation slot is the single source of truth for what
 * implementation the proxy points at right now.
 *
 * Usage (from `contracts/`):
 *   pnpm run ledger:check
 *
 * Requires DEPLOYER_PRIVATE_KEY in .env (not strictly — only read RPC
 * calls — but dotenv/config is loaded for consistency with other scripts).
 */

import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  createPublicClient,
  http,
  keccak256,
  toBytes,
  toHex,
  type Address,
  type Hex,
} from 'viem';

import {
  type ArtifactWithImmutables,
  verifyDeployedBytecodeWithImmutables,
} from './lib/verify-deployed-bytecode.js';
import { saigon } from './lib/saigon.js';

const BASE = resolve(import.meta.dirname ?? '.', '.');

// ── ERC-1967 implementation slot (same expression as existing upgrade scripts) ──

const IMPL_SLOT: Hex = toHex(
  BigInt(keccak256(toBytes('eip1967.proxy.implementation'))) - 1n,
  { size: 32 },
) as Hex;

// ── Ledger schema (strict, no `any`, no non-null assertions) ──

function parseLedger(raw: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error('ERROR: implementation-ledger.json is not valid JSON');
    process.exit(1);
  }

  if (!parsed || typeof parsed !== 'object') {
    console.error('ERROR: implementation-ledger.json root must be an object');
    process.exit(1);
  }

  const obj = parsed as Record<string, unknown>;

  // network
  if (typeof obj.network !== 'string' || obj.network === '') {
    console.error('ERROR: ledger.network must be a non-empty string');
    process.exit(1);
  }

  // chainId
  if (typeof obj.chainId !== 'number' || !Number.isInteger(obj.chainId)) {
    console.error('ERROR: ledger.chainId must be an integer');
    process.exit(1);
  }

  // observedAt
  if (typeof obj.observedAt !== 'string' || obj.observedAt === '') {
    console.error('ERROR: ledger.observedAt must be a non-empty string');
    process.exit(1);
  }

  // proxy
  const proxyRaw = obj.proxy;
  if (!proxyRaw || typeof proxyRaw !== 'object') {
    console.error('ERROR: ledger.proxy must be an object');
    process.exit(1);
  }
  const proxy = proxyRaw as Record<string, unknown>;

  function assertAddress(path: string, value: unknown): Address {
    if (typeof value !== 'string' || !value.startsWith('0x') || value.length !== 42) {
      console.error(`ERROR: ${path} must be a 0x-prefixed 20-byte hex address, got: ${value}`);
      process.exit(1);
    }
    return value as `0x${string}`;
  }

  function assertPositiveInt(path: string, value: unknown): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
      console.error(`ERROR: ${path} must be a positive integer, got: ${value}`);
      process.exit(1);
    }
    return value;
  }

  function assertHex32(path: string, value: unknown): Hex {
    if (typeof value !== 'string' || !value.startsWith('0x') || value.length !== 66) {
      console.error(`ERROR: ${path} must be a 0x-prefixed 32-byte hex hash, got: ${value}`);
      process.exit(1);
    }
    return value as Hex;
  }

  const proxyAddress = assertAddress('ledger.proxy.address', proxy.address);
  const proxyRuntimeBytes = assertPositiveInt('ledger.proxy.runtimeBytes', proxy.runtimeBytes);
  const proxyCodeHash = assertHex32('ledger.proxy.codeHash', proxy.codeHash);

  if (typeof proxy.artifactMatchesChain !== 'boolean') {
    console.error('ERROR: ledger.proxy.artifactMatchesChain must be a boolean');
    process.exit(1);
  }

  // implementation
  const implRaw = obj.implementation;
  if (!implRaw || typeof implRaw !== 'object') {
    console.error('ERROR: ledger.implementation must be an object');
    process.exit(1);
  }
  const impl = implRaw as Record<string, unknown>;

  const implAddress = assertAddress('ledger.implementation.address', impl.address);
  const implRuntimeBytes = assertPositiveInt('ledger.implementation.runtimeBytes', impl.runtimeBytes);
  const implCodeHash = assertHex32('ledger.implementation.codeHash', impl.codeHash);

  if (typeof impl.matchesArtifactInThisCheckout !== 'boolean') {
    console.error('ERROR: ledger.implementation.matchesArtifactInThisCheckout must be a boolean');
    process.exit(1);
  }

  return {
    network: obj.network as string,
    chainId: obj.chainId as number,
    observedAt: obj.observedAt as string,
    proxy: {
      address: proxyAddress,
      runtimeBytes: proxyRuntimeBytes,
      codeHash: proxyCodeHash,
      artifactMatchesChain: proxy.artifactMatchesChain as boolean,
    },
    implementation: {
      address: implAddress,
      runtimeBytes: implRuntimeBytes,
      codeHash: implCodeHash,
      matchesArtifactInThisCheckout: impl.matchesArtifactInThisCheckout as boolean,
    },
  };
}

// ── Main ──

async function main() {
  const ledgerPath = resolve(BASE, '../deployments/saigon/implementation-ledger.json');

  let raw: string;
  try {
    raw = readFileSync(ledgerPath, 'utf8');
  } catch (err: unknown) {
    console.error(`ERROR: cannot read ${ledgerPath}: ${(err as Error).message}`);
    process.exit(1);
  }

  const ledger = parseLedger(raw);
  const proxyAddr: Address = ledger.proxy.address;
  const implAddr: Address = ledger.implementation.address;

  const client = createPublicClient({
    chain: saigon,
    transport: http(),
  });

  type AssertionResult = {
    label: string;
    pass: boolean;
    detail: string;
  };

  const results: AssertionResult[] = [];

  // Read live data from chain
  const [implSlotValue, proxyCode, implCode] = await Promise.all([
    client.getStorageAt({ address: proxyAddr, slot: IMPL_SLOT }),
    client.getBytecode({ address: proxyAddr }),
    client.getBytecode({ address: implAddr }),
  ]);

  // ── Assertion 1: implementation slot address matches ledger ──
  {
    const liveAddr = `0x${implSlotValue?.slice(-40)}` as Address;
    const match = liveAddr.toLowerCase() === implAddr.toLowerCase();
    results.push({
      label: '1. Implementation slot',
      pass: match,
      detail: `slot → ${liveAddr}  ledger → ${implAddr}`,
    });
  }

  // ── Assertion 2: live implementation code hash & length match ledger ──
  {
    if (implCode == null) {
      results.push({
        label: '2. Implementation code hash',
        pass: false,
        detail: `no bytecode at ${implAddr}`,
      });
    } else {
      const liveHash = keccak256(implCode);
      const hexChars = ((implCode as `0x${string}`).length - 2) / 2;
      const hashMatch = liveHash === ledger.implementation.codeHash;
      const lenMatch = hexChars === ledger.implementation.runtimeBytes;
      results.push({
        label: '2. Implementation code hash',
        pass: hashMatch && lenMatch,
        detail: `hash ${liveHash} === ${ledger.implementation.codeHash} ${hashMatch ? '✓' : '✗'} | ${hexChars} bytes === ${ledger.implementation.runtimeBytes} ${lenMatch ? '✓' : '✗'}`,
      });
    }
  }

  // ── Assertion 3: live proxy code hash & length match ledger ──
  {
    if (proxyCode == null) {
      results.push({
        label: '3. Proxy code hash',
        pass: false,
        detail: `no bytecode at ${proxyAddr}`,
      });
    } else {
      const liveHash = keccak256(proxyCode);
      const hexChars = ((proxyCode as `0x${string}`).length - 2) / 2;
      const hashMatch = liveHash === ledger.proxy.codeHash;
      const lenMatch = hexChars === ledger.proxy.runtimeBytes;
      results.push({
        label: '3. Proxy code hash',
        pass: hashMatch && lenMatch,
        detail: `hash ${liveHash} === ${ledger.proxy.codeHash} ${hashMatch ? '✓' : '✗'} | ${hexChars} bytes === ${ledger.proxy.runtimeBytes} ${lenMatch ? '✓' : '✗'}`,
      });
    }
  }

  // ── Assertion 4: proxy artifactMatchesChain === true && deployedBytecode matches ──
  {
    const artifactPath = resolve(BASE, '../deployments/saigon/CryptoDuelsVault_Proxy.json');
    let artifactRaw = '';
    try {
      artifactRaw = readFileSync(artifactPath, 'utf8');
    } catch (err: unknown) {
      results.push({
        label: '4. Proxy artifact',
        pass: false,
        detail: `cannot read proxy artifact: ${(err as Error).message}`,
      });
    }

    if (artifactRaw) {
      let artifact: unknown;
      try {
        artifact = JSON.parse(artifactRaw);
      } catch {
        results.push({
          label: '4. Proxy artifact',
          pass: false,
          detail: 'proxy artifact is not valid JSON',
        });
        artifact = null;
      }

      if (artifact && typeof artifact === 'object' && 'deployedBytecode' in artifact) {
        const deployedBytecode = (artifact as Record<string, unknown>).deployedBytecode;
        if (typeof deployedBytecode !== 'string') {
          results.push({
            label: '4. Proxy artifact',
            pass: false,
            detail: 'deployedBytecode is not a string',
          });
        } else if (!ledger.proxy.artifactMatchesChain) {
          results.push({
            label: '4. Proxy artifact',
            pass: false,
            detail: `artifactMatchesChain is ${ledger.proxy.artifactMatchesChain}, expected true`,
          });
        } else if (deployedBytecode === proxyCode) {
          results.push({
            label: '4. Proxy artifact',
            pass: true,
            detail: `artifactMatchesChain=true and deployedBytecode matches live proxy code`,
          });
        } else {
          results.push({
            label: '4. Proxy artifact',
            pass: false,
            detail: `artifactMatchesChain=true but deployedBytecode differs from live code (artifact=${(deployedBytecode as string).length} chars, live=${(proxyCode as `0x${string}`).length} chars)`,
          });
        }
      }
    }
  }

  // ── Assertion 5: implementation matches artifact check ──
  {
    const artifactPath = resolve(BASE, '../artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');
    let artifactRaw = '';
    try {
      artifactRaw = readFileSync(artifactPath, 'utf8');
    } catch {
      artifactRaw = '';
    }

    let actualMatches: boolean | null = null;
    let note = '';

    if (implCode == null) {
      note = 'no live implementation bytecode to compare';
    } else if (artifactRaw) {
      try {
        const artifact = JSON.parse(artifactRaw) as ArtifactWithImmutables;
        try {
          const result = verifyDeployedBytecodeWithImmutables(implCode, artifact);
          actualMatches = result.match;
          note = `verifyDeployedBytecodeWithImmutables → ${result.match ? 'match' : 'no match'} (masked=${result.maskedBytes} bytes, expected=${result.expectedHash}, actual=${result.actualHash})`;
        } catch (verr: unknown) {
          // Length mismatch → treat as "no match"
          actualMatches = false;
          note = `length mismatch caught: ${(verr as Error).message}`;
        }
      } catch {
        note = 'artifact parse failed';
      }
    } else {
      note = 'no artifact found at artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json';
    }

    const ledgerVal = ledger.implementation.matchesArtifactInThisCheckout;
    const match = actualMatches !== null ? actualMatches === ledgerVal : false;

    results.push({
      label: '5. Implementation vs artifact',
      pass: match,
      detail: `ledger=${ledgerVal}  computed=${actualMatches ?? 'N/A'}  ${note}`,
    });
  }

  // ── Report ──
  let allPass = true;
  for (const r of results) {
    const status = r.pass ? 'PASS' : 'FAIL';
    console.log(`[${status}] ${r.label}  ${r.detail}`);
    if (!r.pass) allPass = false;
  }

  if (allPass) {
    console.log('\nLedger verified — all assertions passed.');
    process.exit(0);
  } else {
    const failures = results.filter((r) => !r.pass).length;
    console.error(
      `\nLedger mismatch: ${failures} of ${results.length} assertions failed.`,
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Unhandled error:', err.message);
  process.exit(1);
});