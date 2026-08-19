/**
 * Fixtures mock para BDD specs de auth-wallet.
 * @test-only — nunca usar estos patrones en código de producción.
 *
 * IMPORTANT: This file is loaded by Cucumber (CommonJS via tsx), NOT by Vitest.
 * Do NOT import from 'vitest' — use manual mock functions instead.
 */

import type { Config } from '../../apps/worker/src/config.js';

export interface MockPlayer {
  playerId: string;
  walletAddress: string;
}

/** Crea un jugador mock con playerId y wallet deterministas. */
export function createMockPlayer(
  playerId = 'player-42',
  walletAddress = '0xabc...def',
): MockPlayer {
  return { playerId, walletAddress };
}

/** Crea un JWT mock con payload { playerId, walletAddress }. @test-only — NO usar en producción. */
export function createMockJWT(playerId = 'player-42', walletAddress = '0xabc...def'): string {
  return `mock-jwt.${playerId}.${walletAddress}`;
}

/**
 * Convierte USDC (6 decimales) a satoshis BigInt.
 * Acepta string | number porque Cucumber 13 convierte capturas regex (\d+) a number
 * en runtime. Regla GGA: USDC siempre BigInt, nunca float.
 */
export function usdcToSatoshis(usdc: string | number): bigint {
  const raw = String(usdc);
  const [whole = '0', frac = ''] = raw.replace(/_/g, '').split('.');
  const fracPadded = (frac + '000000').slice(0, 6);
  return BigInt(whole) * 1_000_000n + BigInt(fracPadded);
}

/** Genera nonces deterministas para tests (secuencia incremental, no criptográfica). */
let nonceCounter = 0;
export const fakeNonce = (): string => `nonce-${(++nonceCounter).toString(36)}`;

/**
 * Creates a manual mock function (no vitest dependency — Cucumber CommonJS).
 * Returns a callable function with mockReturnValue/mockReset support.
 */
function createMockFn(
  defaultReturn: unknown,
): (() => unknown) & {
  mockReturnValue: (v: unknown) => void;
  mockReset: () => void;
  _calls: unknown[][];
} {
  let _value = defaultReturn;
  const fn = (() => _value) as (() => unknown) & {
    mockReturnValue: (v: unknown) => void;
    mockReset: () => void;
    _calls: unknown[][];
  };
  fn.mockReturnValue = (v: unknown) => {
    _value = v;
  };
  fn.mockReset = () => {
    _value = defaultReturn;
  };
  fn._calls = [];
  return fn;
}

/**
 * Crea un Config mock con valores por defecto para BDD tests.
 * Cada llamada crea nuevos mock functions — intended for per-scenario use.
 * No vitest dependency — Cucumber loads this file in CommonJS mode.
 */
export function createMockConfig(
  overrides: {
    domainAllowed?: boolean;
    originAllowed?: boolean;
    chainId?: number;
    nodeEnv?: string;
    siweVerboseAuthLog?: boolean;
  } = {},
): Config {
  const {
    domainAllowed = true,
    originAllowed = true,
    chainId = 2020,
    nodeEnv = 'test',
    siweVerboseAuthLog = false,
  } = overrides;
  return {
    siweDomains: { isAllowedDomain: createMockFn(domainAllowed) },
    allowedOrigins: { isAllowedOrigin: createMockFn(originAllowed) },
    chainId,
    roninRpcUrl: 'http://localhost:8545',
    nodeEnv,
    siweVerboseAuthLog,
  } as unknown as Config;
}

/**
 * Testable SiweVerifier — wraps real verification logic with injectable parse/verify.
 * Used ONLY in BDD step definitions where vi.mock() is not available.
 * @test-only — never import from production code.
 */
export class TestableSiweVerifier {
  private parseFn: ((message: string) => Record<string, unknown>) | undefined;
  private verifyFn:
    | ((args: { message: string; signature: string }) => Promise<boolean>)
    | undefined;

  constructor(
    private readonly nonceManager: {
      consume(nonce: string): Promise<string | null>;
      generate(): Promise<string>;
    },
    private readonly cfg: unknown,
  ) {}

  /** Inject per-scenario mock functions for parseSiweMessage and verifySiweMessage. */
  setMocks(opts: {
    parseFn?: (message: string) => Record<string, unknown>;
    verifyFn?: (args: { message: string; signature: string }) => Promise<boolean>;
  }): void {
    this.parseFn = opts.parseFn;
    this.verifyFn = opts.verifyFn;
  }

  /** Clear injected mocks — falls back to real viem functions. */
  clearMocks(): void {
    this.parseFn = undefined;
    this.verifyFn = undefined;
  }

  async verify(
    messageStr: string,
    signature: string,
    expectedNonce: string,
  ): Promise<{ success: boolean; address?: `0x${string}` }> {
    // We can't mock internal imports, so we replicate the verify flow
    // with mockable entry points. This is the BDD test surface.
    const safeCompare = (a: string, b: string): boolean => {
      if (a.length !== b.length) return false;
      let result = 0;
      for (let i = 0; i < a.length; i++) {
        result |= a.charCodeAt(i) ^ b.charCodeAt(i);
      }
      return result === 0;
    };

    let nonceValid = false;
    let sigValid = false;
    let address: string | undefined;

    try {
      const fields = this.parseFn
        ? (this.parseFn(messageStr) as Record<string, unknown>)
        : (await import('viem/siwe')).parseSiweMessage(messageStr);

      const wellFormed =
        !!fields.address &&
        !!fields.domain &&
        !!fields.uri &&
        !!fields.version &&
        fields.nonce !== undefined &&
        fields.chainId !== undefined &&
        !!fields.issuedAt;

      if (wellFormed) {
        const nonceMatches = safeCompare(fields.nonce as string, expectedNonce);
        const nonceConsumed = await this.nonceManager.consume(expectedNonce);
        nonceValid = nonceMatches && nonceConsumed !== null;

        const cfg = this.cfg as {
          chainId: number;
          siweDomains: { isAllowedDomain: (d: string) => boolean };
          allowedOrigins: { isAllowedOrigin: (o: string) => boolean };
        };
        const chainValid = (fields.chainId as number) === cfg.chainId;
        const domainValid = cfg.siweDomains.isAllowedDomain(fields.domain as string);
        const uriValid = cfg.allowedOrigins.isAllowedOrigin(fields.uri as string);

        const now = Date.now();
        const hasExpiration = !!fields.expirationTime;
        const timeValid =
          hasExpiration &&
          (fields.expirationTime as Date).getTime() > now &&
          (!fields.notBefore || (fields.notBefore as Date).getTime() <= now);

        if (this.verifyFn) {
          sigValid = await this.verifyFn({ message: messageStr, signature });
        } else {
          const { verifySiweMessage } = await import('viem/siwe');
          const { createPublicClient, http } = await import('viem');
          const client = createPublicClient({ transport: http() });
          sigValid = await verifySiweMessage(client, {
            message: messageStr,
            signature: signature as `0x${string}`,
          });
        }

        if (sigValid) {
          address = fields.address as string;
        }

        // All gates must pass (matching production siwe.ts:166-179)
        const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
        if (
          nonceValid &&
          sigValid &&
          domainValid &&
          chainValid &&
          uriValid &&
          hasExpiration &&
          timeValid &&
          address &&
          address.toLowerCase() !== ZERO_ADDRESS
        ) {
          return { success: true, address: address as `0x${string}` };
        }
      }
    } catch {
      // Parse or verification error
    }

    return { success: false };
  }
}

/** Construye un string de mensaje SIWE válido a partir de nonce y campos por defecto. */
export function buildDefaultSiweMessage(nonce: string): string {
  const now = new Date().toISOString();
  const exp = new Date(Date.now() + 300_000).toISOString();
  return [
    'cryptoduels.gg wants you to sign in with your Ethereum account:',
    '0x1234567890abcdef1234567890abcdef12345678',
    '',
    'Sign in to CryptoDuels',
    '',
    `URI: "https://cryptoduels.gg"`,
    `Version: 1`,
    `Chain ID: 2020`,
    `Nonce: ${nonce}`,
    `Issued At: ${now}`,
    `Expiration Time: ${exp}`,
  ].join('\n');
}
