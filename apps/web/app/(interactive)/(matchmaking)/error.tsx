'use client';

import { RouteError } from '@/shared/ui/RouteError';

export default function MatchmakingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <RouteError error={error} reset={reset} />;
}
