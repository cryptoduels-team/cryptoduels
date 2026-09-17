/** Delay between bot re-match retries after a stale inDuel desync (ms). */
export const BOT_RETRY_DELAY_MS = 3_000;

/** Maximum desync recovery attempts before giving up. */
export const MAX_DESYNC_RECOVERIES = 3;

/** Maximum bot match attempts per queue key before giving up (retry/desync caps). */
export const MAX_BOT_RETRIES = 5;
