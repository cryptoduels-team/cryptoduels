/**
 * `DuelIntentSection` — the section that decides between creating an intent and
 * joining one from `?intent=`.
 *
 * Runs on the real component tree: real `useJoinIntent`, `useCreateDuelIntent` and
 * `useOpenIntent`, real wagmi, real viem, and a scripted JSON-RPC endpoint
 * (`@/test/wagmi-harness`). Only `next/navigation` is faked, because there is no
 * App Router in jsdom and the query string is the input under test.
 */

import {
  VAULT_INTENT_READ_FRAGMENTS,
  VAULT_READ_FRAGMENTS,
} from '@cryptoduels/shared/constants/vault-abi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import {
  type AbiFunction,
  encodeAbiParameters,
  parseAbiParameters,
  toFunctionSelector,
} from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HARNESS_ADDRESS, harness } from '@/test/wagmi-harness';
import { walletWrapper } from '@/test/wallet-context';
import { DuelIntentSection } from './DuelIntentSection';

const mockSearchParamGet = vi.fn();
const mockRouterPush = vi.fn();

vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: mockSearchParamGet }),
  useRouter: () => ({ push: mockRouterPush }),
}));

const SELECTOR = {
  fee: toFunctionSelector(
    VAULT_READ_FRAGMENTS.find((f) => f.name === 'vrfFeeFallback') as AbiFunction,
  ),
  intent: toFunctionSelector(
    VAULT_INTENT_READ_FRAGMENTS.find((f) => f.name === 'readDuelIntent') as AbiFunction,
  ),
};

const FEE = 10_000_000_000_000_000n;
const OPPONENT = '0x1111111111111111111111111111111111111111' as const;

const INTENT_OUTPUTS = parseAbiParameters(
  'address player, uint256 amount, uint256 expiresAt, uint8 tier, uint8 gameType, bool open, uint8 skillAtCreation',
);

function encodeFee(fee: bigint): string {
  return encodeAbiParameters(parseAbiParameters('uint256'), [fee]);
}

function encodeIntent(args: {
  player: `0x${string}`;
  amount?: bigint;
  expiresAt: bigint;
  gameType?: number;
  open?: boolean;
}): string {
  return encodeAbiParameters(INTENT_OUTPUTS, [
    args.player,
    args.amount ?? 1_000_000n,
    args.expiresAt,
    // A chess duel: the skill classification is what decides whether the join is
    // allowed to carry RON, so it is part of the fixture rather than a default.
    1,
    args.gameType ?? 3,
    args.open ?? true,
    2,
  ]);
}

type Answers = {
  fee?: bigint | (() => bigint | Error);
  intent?: () => string | Error;
};

/** Route `eth_call` by selector, which is what the contract sees anyway. */
function ethCallScript(answers: Answers) {
  return (params: unknown) => {
    const [call] = params as [{ data?: string }];
    const data = call?.data ?? '';

    if (data.startsWith(SELECTOR.fee)) {
      const fee = typeof answers.fee === 'function' ? answers.fee() : (answers.fee ?? FEE);
      console.log('[DBG-fee]', String(fee));
      if (fee instanceof Error) throw fee;
      return encodeFee(fee);
    }

    if (data.startsWith(SELECTOR.intent)) {
      const intent = answers.intent?.();
      if (intent instanceof Error) throw intent;
      if (intent === undefined) throw new Error('no intent scripted');
      return intent;
    }

    throw new Error(`DuelIntentSection test: unscripted call ${data.slice(0, 10)}`);
  };
}

const queryClients: QueryClient[] = [];

function renderSection(
  options: { answers?: Answers; address?: `0x${string}`; connected?: boolean } = {},
) {
  const { answers = {}, address = HARNESS_ADDRESS, connected = true } = options;
  const queryClient = new QueryClient({
    // retryDelay 0: the component asks for retry: 2 itself, and the exponential
    // backoff would add seconds of waiting to a test that only checks the message.
    defaultOptions: {
      queries: { retry: false, retryDelay: 0, gcTime: 0, refetchOnWindowFocus: false },
    },
  });
  queryClients.push(queryClient);

  const config = harness({ eth_call: ethCallScript(answers) });
  const Wallet = walletWrapper({
    address: connected ? address : undefined,
    isConnected: connected,
  });

  render(<DuelIntentSection />, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <config.Wrapper>
          <Wallet>{children}</Wallet>
        </config.Wrapper>
      </QueryClientProvider>
    ),
  });

  return { config, queryClient };
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  for (const client of queryClients.splice(0)) client.clear();
  cleanup();
});

describe('DuelIntentSection', () => {
  it('renders the create panel when there is no intent in the URL', async () => {
    mockSearchParamGet.mockReturnValue(null);
    renderSection();

    expect(
      await screen.findByRole('button', { name: 'Crear intención de duelo' }),
    ).toBeInTheDocument();
  });

  it('keeps the fee fresh on focus instead of quoting a stale price', async () => {
    mockSearchParamGet.mockReturnValue(null);
    const { queryClient } = renderSection({ answers: { fee: FEE } });

    await waitFor(() => {
      expect(
        queryClient
          .getQueryCache()
          .getAll()
          .some((query) => JSON.stringify(query.queryKey).includes('vrfFeeFallback')),
      ).toBe(true);
    });

    const feeQuery = queryClient
      .getQueryCache()
      .getAll()
      .find((query) => JSON.stringify(query.queryKey).includes('vrfFeeFallback'));

    // The app-wide default is refetchOnWindowFocus: false, so this option IS the fix.
    // Without an assertion here, deleting it keeps every test green and brings back a
    // tab quoting yesterday's price — on a path where the player pays it.
    const feeOptions = feeQuery?.options as
      | {
          refetchOnWindowFocus?: unknown;
          staleTime?: number;
        }
      | undefined;
    expect(feeOptions?.refetchOnWindowFocus).toBe('always');
    expect(feeOptions?.staleTime).toBe(60_000);
  });

  it('says so and offers a retry when the fee cannot be read', async () => {
    mockSearchParamGet.mockReturnValue(null);
    // The component asks for retry: 2 of its own, so the backoff is advanced instead of
    // waited: the assertion is about the message, not about how long TanStack waits.
    vi.useFakeTimers();
    renderSection({ answers: { fee: () => new Error('rpc down') } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    vi.useRealTimers();

    expect(await screen.findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent(
      /comisión de azar/i,
    );
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument();
  });

  it('renders the join panel for ?intent=7', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));
    renderSection({
      answers: {
        intent: () =>
          encodeIntent({
            player: OPPONENT,
            expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
          }),
      },
    });

    expect(
      await screen.findByRole('button', { name: /unirse al duelo/i }, { timeout: 3000 }),
    ).toBeInTheDocument();
  });

  it('hides the join button when the connected player owns the intent', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));
    renderSection({
      answers: {
        intent: () =>
          encodeIntent({
            player: HARNESS_ADDRESS,
            expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
          }),
      },
    });

    expect(
      await screen.findByText('No puedes unirte a tu propio intent.', {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /unirse al duelo/i })).not.toBeInTheDocument();
  });

  it('shows the expired message without a join button', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));
    renderSection({
      answers: {
        intent: () =>
          encodeIntent({
            player: OPPONENT,
            expiresAt: BigInt(Math.floor(Date.now() / 1000)) - 10n,
          }),
      },
    });

    expect(
      await screen.findByText(/Este intent ya expir/, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /unirse al duelo/i })).not.toBeInTheDocument();
  });

  it('reports an unreadable intent instead of rendering an empty panel', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));
    renderSection({ answers: { intent: () => new Error('revert') } });

    expect(
      await screen.findByText(/No se pudo leer el intent/, {}, { timeout: 3000 }),
    ).toBeInTheDocument();
  });
});
