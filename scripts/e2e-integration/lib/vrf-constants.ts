/**
 * Shared VRF constants for the F2-P0 integration stack.
 *
 * Both the VRF bot sidecar (`scripts/e2e-integration/vrf-bot.ts`) and the
 * test-side fixture helper (`apps/web/e2e-integration/fixtures/chain-helpers.ts`,
 * inside `fulfillVrfForDuel`) compute the same deterministic seed:
 * `keccak256(reqHash || VRF_BOT_SALT)`. Drift between the two sides would
 * cause RED-4 to silently produce a different winner than the bot — so the
 * salt MUST live in one place.
 *
 * The salt itself is opaque random bytes; deterministic so duels are
 * reproducible across test runs.
 */
import type { Hex } from 'viem';

export const VRF_BOT_SALT: Hex =
  '0xcd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00cd00';
