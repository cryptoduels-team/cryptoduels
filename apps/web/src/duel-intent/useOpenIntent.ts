'use client';

import { useEffect, useRef, useState } from 'react';
import { usePublicClient } from 'wagmi';
import { CHAIN_ID, VAULT_ADDRESS } from '@/contracts/addresses';
import { useWallet } from '@/wallet/context/WalletContext';
import { VAULT_INTENT_READ_FRAGMENTS } from './vault-abi';

// ── Types ──────────────────────────────────────────────────────────────────

export interface OpenIntentInfo {
  /** The intent ID. */
  intentId: bigint;
  /** The tier id. */
  tier: number;
  /** The game type. */
  gameType: number;
  /**
   * Frozen skill/chance classification: 0 = not recorded, 1 = chance, 2 = skill.
   * 0 only happens for intents created before the field existed, and the caller falls
   * back to the local list in that case.
   */
  skillAtCreation?: number;
  /** Entry amount (USDC, in units). */
  amount: bigint;
  /** Expiration timestamp (block.timestamp at creation + 60s). */
  expiresAt: bigint;
  /** Seconds remaining, or 0 if expired. */
  secondsRemaining: number;
  /** Whether the intent is still open. */
  open: boolean;
  /** Whether the intent has passed its expiration time. */
  expired: boolean;
}

/**
 * Monitors the player's open intent by polling `readDuelIntent`.
 *
 * The hook receives the intentId (from `useCreateDuelIntent`'s `SET_OPEN`
 * state) and watches for expiry or cancellation by re-reading every second.
 *
 * This is a deliberate trade-off: instead of subscribing to a blockchain
 * event stream (which the frontend doesn't currently maintain), we poll the
 * single read call. The overhead is negligible — one JSON-RPC call per
 * player, once per second, and only while the intent is alive (≤ 60s).
 */
export function useOpenIntent(intentId: bigint | undefined) {
  const { address } = useWallet();
  const publicClient = usePublicClient({ chainId: CHAIN_ID });

  const [info, setInfo] = useState<OpenIntentInfo | null>(null);
  const [isExpired, setIsExpired] = useState(false);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);

  /**
   * Read the current state of an intent from the chain.
   *
   * Returns null if the read fails or the intent doesn't exist.
   */
  async function readIntent(): Promise<OpenIntentInfo | null> {
    if (!address || !VAULT_ADDRESS || !publicClient || !intentId) {
      return null;
    }

    try {
      const result = await publicClient.readContract({
        address: VAULT_ADDRESS,
        abi: VAULT_INTENT_READ_FRAGMENTS,
        functionName: 'readDuelIntent',
        args: [intentId],
      });

      // readContract infers [address, bigint, bigint, number, number, boolean]
      const [player, amount, expiresAt, tier, gameType, open, skillAtCreation] =
        result as unknown as [`0x${string}`, bigint, bigint, number, number, boolean, number];

      if (player.toLowerCase() !== address.toLowerCase()) {
        // This intent belongs to someone else — ignore.
        return null;
      }

      const now = BigInt(Math.floor(Date.now() / 1000));
      const expired = !open || now >= expiresAt;
      const secondsRemaining = open ? Number(expiresAt - now) : 0;

      return {
        intentId,
        tier,
        gameType,
        skillAtCreation: typeof skillAtCreation === 'number' ? skillAtCreation : 0,
        amount,
        expiresAt,
        secondsRemaining: Math.max(secondsRemaining, 0),
        open,
        expired,
      };
    } catch {
      // RPC error — leave info unchanged, don't crash.
      return null;
    }
  }

  // Keep readIntent fresh in a ref so the effect's deps stay stable
  // (readIntent closes over state that changes every render).
  const readIntentRef = useRef(readIntent);
  useEffect(() => {
    readIntentRef.current = readIntent;
  });

  // Start polling when intentId is provided and address is connected.
  useEffect(() => {
    if (!intentId || !address) {
      setInfo(null);
      setIsExpired(false);
      return;
    }

    cancelledRef.current = false;

    // Initial read.
    readIntentRef.current().then((current) => {
      if (cancelledRef.current) return;
      setInfo(current);
      if (current?.expired) {
        setIsExpired(true);
      }
    });

    // Poll every second while the intent is alive.
    intervalRef.current = setInterval(async () => {
      const current = await readIntentRef.current();
      if (cancelledRef.current) return;
      setInfo(current);
      if (current?.expired) {
        setIsExpired(true);
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      }
    }, 1_000);

    return () => {
      cancelledRef.current = true;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [intentId, address]);

  return {
    /** Current intent info, or null if not loaded. */
    info,
    /** Whether the intent has expired. */
    isExpired,
  };
}
