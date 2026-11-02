/**
 * Web telemetry, from the browser to Axiom.
 *
 * The browser cannot talk to Axiom itself: that would mean shipping the OTLP
 * token to every visitor. So the event goes to our own `/api/log`, which holds
 * the credential server-side and forwards it (see
 * `docs/runbooks/log-shipping-axiom.md`).
 *
 * This must never break a money flow. Every path here is best-effort: if the
 * request fails, the caller never learns about it, because a lost log line is
 * cheaper than a failed deposit.
 */

/** Field values a caller may attach. Undefined keys are dropped, not sent. */
export type LogFields = Record<string, string | number | boolean | undefined>;

export type LogLevel = 'error' | 'warn' | 'info';

const ENDPOINT = '/api/log';

/**
 * Report one UI event.
 *
 * Uses `sendBeacon` when available so the event survives the page being
 * navigated away right after it — exactly what happens when a flow fails and the
 * player leaves. Falls back to a keepalive fetch.
 */
export function logEvent(event: string, fields: LogFields = {}, level: LogLevel = 'error'): void {
  try {
    const present = Object.fromEntries(
      Object.entries(fields).filter(
        (entry): entry is [string, string | number | boolean] => entry[1] !== undefined,
      ),
    );
    const body = JSON.stringify({ event, fields: present, level });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const queued = navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
      if (queued) return;
    }

    void fetch(ENDPOINT, {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json' },
      keepalive: true,
    }).catch(() => {
      // Telemetry is best-effort by contract.
    });
  } catch {
    // A telemetry failure must never surface to the player.
  }
}
