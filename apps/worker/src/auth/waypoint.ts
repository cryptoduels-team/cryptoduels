/**
 * Ronin Waypoint JWT validation via JWKS endpoint.
 *
 * Validates JWT ID tokens issued by Ronin Waypoint (social login) using
 * the JWKS endpoint. Auto-caches keys with 30s cooldown between re-fetches.
 * Handles key rotation gracefully.
 *
 * Env var required: WAYPOINT_CLIENT_ID (from Developer Console).
 * If unset, Waypoint auth is disabled (WaypointValidator not instantiated).
 */

import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { logger } from '../logger.js';

const WAYPOINT_JWKS_URI = 'https://waypoint.roninchain.com/.well-known/jwks.json';
const WAYPOINT_ISSUER = 'https://id.skymavis.com';

export interface WaypointPayload extends JWTPayload {
  sub: string;
  roninAddress?: string;
}

export class WaypointValidator {
  private jwks;

  constructor(private readonly clientId: string) {
    this.jwks = createRemoteJWKSet(new URL(WAYPOINT_JWKS_URI), {
      cooldownDuration: 30_000,
    });
  }

  async verify(token: string): Promise<WaypointPayload> {
    try {
      const { payload } = await jwtVerify(token, this.jwks, {
        issuer: WAYPOINT_ISSUER,
        audience: this.clientId,
        clockTolerance: '60s',
      });

      if (!payload.sub) {
        throw new Error('Waypoint JWT missing sub claim');
      }

      return payload as WaypointPayload;
    } catch (err) {
      if (err instanceof Error && err.message.includes('no applicable key found')) {
        logger.warn('waypoint:jwt_key_rotation', { error: err.message });
        throw new Error('JWKS key mismatch — possible key rotation or forged token');
      }
      throw err;
    }
  }
}
