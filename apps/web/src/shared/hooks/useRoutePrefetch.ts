'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

/**
 * Prefetch routes the user is likely to visit next based on current page.
 * Runs once on mount — no useEffect dependency watching.
 */
export function useRoutePrefetch() {
  const { prefetch } = useRouter();
  const pathname = usePathname();

  useMountEffect(() => {
    switch (pathname) {
      case '/':
        // Landing → user likely goes to lobby
        prefetch('/lobby');
        break;
      case '/lobby':
        // Lobby → user selects game → goes to matchmaking
        prefetch('/matchmaking');
        prefetch('/wallet');
        break;
      case '/matchmaking':
        // Matchmaking → found → duel
        prefetch('/duel');
        break;
      case '/duel':
        // Duel → back to lobby or history
        prefetch('/lobby');
        prefetch('/history');
        break;
      case '/wallet':
        // Wallet → deposit or withdraw
        prefetch('/wallet/deposit');
        prefetch('/wallet/withdraw');
        break;
    }
  });
}
