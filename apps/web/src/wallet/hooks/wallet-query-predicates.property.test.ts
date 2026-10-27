/**
 * Property-based invariants for WalletQueryPredicates — §1 of `docs/constitutions/WALLET-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Origen del SUT: `bugfix/ronin-stale-read-after-write` (Engram #397). Los 3 predicates
 * filtran wagmi v2 readContract queryKeys (`['readContract', { address, functionName, args, chainId }]`)
 * para targeting selectivo de cache mutations tras deposit/withdraw.
 */

import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// ─── Module mocks ─────────────────────────────────────────────────────

// The predicates compare against the addresses configured for this deployment, so
// these must be the same constants. Hardcoded placeholders would let a real config
// change pass unnoticed — which is exactly what happened: this suite was excluded
// from every run and kept a stale pair.
const {
  VAULT_ADDRESS: VAULT_ADDR,
  USDC_ADDRESS: USDC_ADDR,
  CHAIN_ID,
} = await import('@/contracts/addresses');

vi.mock('wagmi', () => ({
  useReadContract: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: vi.fn(),
}));

vi.mock('viem', () => ({
  formatUnits: (v: bigint, _d: number) => v.toString(),
}));

const { isAllowanceQuery, isPlayerBalanceQuery, isUsdcBalanceQuery } = await import(
  './usePlayerBalance'
);

// ─── Helpers ──────────────────────────────────────────────────────────

/** 20-byte hex from numeric seed — collision-free domain (skip 0x000…). */
function addressFromSeed(n: number): `0x${string}` {
  return `0x${(n + 1).toString(16).padStart(40, '0')}` as `0x${string}`;
}

const PLAYER = addressFromSeed(0);
const OTHER = addressFromSeed(1);

/** Arbitrary that produces queryKeys malformed in every documented way. */
function arbitraryGarbageQueryKey() {
  return fc.oneof(
    // (1) Wrong scope — `simulateContract`, `useReadContracts`, etc. share the
    //     params shape with `readContract`. The predicate must reject these.
    fc.constant([
      'simulateContract',
      { address: VAULT_ADDR, functionName: 'balances', args: [PLAYER], chainId: CHAIN_ID },
    ]),
    fc.constant([
      'readContracts',
      { address: VAULT_ADDR, functionName: 'balances', args: [PLAYER], chainId: CHAIN_ID },
    ]),
    // (2) Length < 2 (only scope, no params).
    fc.constant(['readContract']),
    fc.constant([]),
    // (3) Params is null.
    fc.constant(['readContract', null]),
    // (4) Params is undefined.
    fc.constant(['readContract', undefined]),
    // (5) Params is not an object (string / number / boolean).
    fc.tuple(fc.constant('readContract'), fc.string()),
    fc.tuple(fc.constant('readContract'), fc.integer()),
    fc.tuple(fc.constant('readContract'), fc.boolean()),
    // (6) Params has no functionName.
    fc.constant(['readContract', { address: VAULT_ADDR, args: [PLAYER], chainId: CHAIN_ID }]),
    // (7) Params has no args.
    fc.constant(['readContract', { functionName: 'balances', chainId: CHAIN_ID }]),
    // (8) Params.args is not an array.
    fc.constant([
      'readContract',
      { functionName: 'balances', args: 'not-array', chainId: CHAIN_ID },
    ]),
    fc.constant(['readContract', { functionName: 'balances', args: null, chainId: CHAIN_ID }]),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('WalletQueryPredicates · property-based invariants', () => {
  // ─── INV-PredicateRejectsGarbage ──────────────────────────────────────
  //
  // Para CUALQUIER queryKey malformado, los 3 predicates retornan false sin throw.
  //
  // Why it matters: si un predicate lanzara o retornara true ante garbage, una
  // invalidación masiva podría matchear queries no relacionadas y producir refetches
  // espurios contra el RPC de Ronin (~3s read-after-write delay).

  it('INV-PredicateRejectsGarbage — los 3 predicates retornan false sin throw para cualquier queryKey malformado', () => {
    fc.assert(
      fc.property(arbitraryGarbageQueryKey(), (qk) => {
        // Sanity: el predicate fue invocado (rules out vacuous pass donde el qk era válido por accidente).
        // Si el qk pasara los 3 predicates, el test detectaría una arbitrary mal construida.
        const a = isPlayerBalanceQuery(qk as readonly unknown[], PLAYER);
        const b = isUsdcBalanceQuery(qk as readonly unknown[], PLAYER);
        const c = isAllowanceQuery(qk as readonly unknown[], PLAYER);

        // Invariant 1: ningún predicate lanza (probado por la ausencia de throw aquí).
        // Invariant 2: los 3 predicates retornan exactamente false.
        expect(a).toBe(false);
        expect(b).toBe(false);
        expect(c).toBe(false);
      }),
      { numRuns: 25 },
    );
  });

  // ─── INV-PlayerBalancePredicateAndAuthority ───────────────────────────
  //
  // isPlayerBalanceQuery(qk, player) === true SSI los 3 ejes coinciden:
  //   functionName === 'balances' Y address === VAULT_ADDRESS Y args[0] === player.
  //
  // Why it matters: sin esta cota, una invalidación post-deposit podría matchear
  // queries de USDC.balanceOf en lugar de Vault.balances, refetching contra el RPC y
  // reintroduciendo el bug que motivó este código (Engram #397).

  it('INV-PlayerBalancePredicateAndAuthority — true SI Y SOLO SI functionName=balances Y address=VAULT Y args[0]=player', () => {
    fc.assert(
      fc.property(
        // Eje 1: functionName puede ser el correcto o un mismatch.
        fc.constantFrom('balances', 'allowance', 'balanceOf', 'totalSupply', 'name'),
        // Eje 2: address puede ser VAULT_ADDR o cualquier otra address generada.
        fc.oneof(
          fc.constant(VAULT_ADDR),
          fc.integer({ min: 2, max: 1000 }).map((n) => addressFromSeed(n)),
        ),
        // Eje 3: args[0] puede ser PLAYER o OTHER (con OTHER ≠ PLAYER por construcción).
        fc.oneof(fc.constant(PLAYER), fc.constant(OTHER)),
        (functionName, address, argFirst) => {
          const qk = [
            'readContract',
            { address, functionName, args: [argFirst], chainId: CHAIN_ID },
          ];

          // Sanity: VAULT_ADDR está realmente definido (rules out vacuous pass donde
          // el mock se rompió y comparamos undefined === undefined).
          expect(VAULT_ADDR).toBeDefined();

          const result = isPlayerBalanceQuery(qk as readonly unknown[], PLAYER);

          // El AND de los 3 ejes — true ssi los 3 coinciden.
          const expected =
            functionName === 'balances' && address === VAULT_ADDR && argFirst === PLAYER;

          // Invariant: el predicate respeta el AND exacto.
          expect(result).toBe(expected);
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-AllowancePredicatePlayerIsolation ────────────────────────────
  //
  // isAllowanceQuery(qk, owner) === true SOLO si args[0] === owner exacto.
  // Para args[0] ≠ owner, false — aislamiento entre cuentas.
  //
  // Why it matters: un usuario nunca debe poder afectar (vía optimistic update post-tx)
  // el cache del jugador conectado en otra pestaña del mismo navegador. Esta es la
  // primera línea de aislamiento en multi-account.

  it('INV-AllowancePredicatePlayerIsolation — args[0] ≠ owner ⇒ false (aislamiento entre cuentas)', () => {
    fc.assert(
      fc.property(
        // Generar una address arbitraria distinta de PLAYER (seed >= 1 por el +1 de addressFromSeed).
        fc.integer({ min: 1, max: 10_000 }).map((n) => addressFromSeed(n)),
        (otherOwner) => {
          // Sanity: la address generada es distinta de PLAYER (rules out vacuous pass).
          expect(otherOwner).not.toBe(PLAYER);

          // queryKey canónico para la allowance del `otherOwner` hacia el Vault.
          const qkValid = [
            'readContract',
            {
              address: USDC_ADDR,
              functionName: 'allowance',
              args: [otherOwner, VAULT_ADDR],
              chainId: CHAIN_ID,
            },
          ];

          // Invariant 1: el predicate rechaza el queryKey al pasar PLAYER como owner
          // si args[0] ≠ PLAYER (aislamiento entre cuentas).
          expect(isAllowanceQuery(qkValid as readonly unknown[], PLAYER)).toBe(false);

          // Invariant 2 (control): el mismo queryKey con el owner correcto matchea —
          // confirma que el rechazo del paso 1 NO es por otro eje (functionName, shape, address).
          expect(isAllowanceQuery(qkValid as readonly unknown[], otherOwner)).toBe(true);
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-AllowancePredicateContractAndSpenderAuthority ───────────────
  //
  // Para que `isAllowanceQuery(qk, owner)` devuelva true, el queryKey debe cumplir
  // SIMULTÁNEAMENTE: address === USDC_ADDRESS (eje contrato), args[0] === owner
  // (eje propietario), args[1] === VAULT_ADDRESS (eje spender). Cualquier mismatch
  // en los 3 ejes ⇒ false.
  //
  // Why it matters: sin la verificación del spender (`args[1]`), una invalidación
  // tras deposit en el Vault matchearía allowance queries hacia OTROS spenders del
  // mismo USDC owner (e.g., un router DEX). Eso refetchea contra Ronin RPC con
  // ~3s de delay y reintroduce el bug original (Engram #397). Sin la verificación
  // del contract-address (`USDC_ADDRESS`), una allowance hacia otro ERC-20 con la
  // misma signatura matchearía y se sobrescribiría con `setQueriesData`.

  it('INV-AllowancePredicateContractAndSpenderAuthority — true SI Y SOLO SI address=USDC Y args[0]=owner Y args[1]=VAULT', () => {
    fc.assert(
      fc.property(
        // Eje contrato: USDC correcto o cualquier otra address.
        fc.oneof(
          fc.constant(USDC_ADDR),
          fc.integer({ min: 100, max: 1000 }).map((n) => addressFromSeed(n)),
        ),
        // Eje spender: VAULT correcto o cualquier otra address.
        fc.oneof(
          fc.constant(VAULT_ADDR),
          fc.integer({ min: 100, max: 1000 }).map((n) => addressFromSeed(n)),
        ),
        (contractAddr, spender) => {
          const qk = [
            'readContract',
            {
              address: contractAddr,
              functionName: 'allowance',
              args: [PLAYER, spender],
              chainId: CHAIN_ID,
            },
          ];

          // Sanity: USDC_ADDR y VAULT_ADDR están definidos (rules out vacuous pass).
          expect(USDC_ADDR).toBeDefined();
          expect(VAULT_ADDR).toBeDefined();

          const result = isAllowanceQuery(qk as readonly unknown[], PLAYER);
          const expected = contractAddr === USDC_ADDR && spender === VAULT_ADDR;

          expect(result).toBe(expected);
        },
      ),
      { numRuns: 25 },
    );
  });
});
