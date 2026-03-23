'use client';

import { useRouter, usePathname } from 'next/navigation';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

/**
 * Prefetch routes the user is likely to visit next based on current page.
 * Runs once on mount — no useEffect dependency watching.
 */
export function useRoutePrefetch() {
  const router = useRouter();
  const pathname = usePathname();

  useMountEffect(() => {
    switch (pathname) {
      case '/':
        // Landing → user likely goes to lobby
        router.prefetch('/lobby');
        break;
      case '/lobby':
        // Lobby → user selects game → goes to matchmaking
        router.prefetch('/matchmaking');
        router.prefetch('/wallet');
        break;
      case '/matchmaking':
        // Matchmaking → found → duel
        router.prefetch('/duel');
        break;
      case '/duel':
        // Duel → back to lobby or history
        router.prefetch('/lobby');
        router.prefetch('/history');
        break;
      case '/wallet':
        // Wallet → deposit or withdraw
        router.prefetch('/wallet/deposit');
        router.prefetch('/wallet/withdraw');
        break;
    }
  });
}
