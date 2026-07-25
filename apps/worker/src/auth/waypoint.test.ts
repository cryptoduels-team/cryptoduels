/**
 * WaypointValidator tests — JWKS JWT validation for Ronin Waypoint.
 *
 * Mocks: jose (createRemoteJWKSet, jwtVerify), logger.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WaypointValidator } from './waypoint.js';

const { mockJwtVerify } = vi.hoisted(() => ({
  mockJwtVerify: vi.fn(),
}));

vi.mock('jose', () => ({
  createRemoteJWKSet: vi.fn(() => ({})),
  jwtVerify: mockJwtVerify,
}));

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}));

const VALID_TOKEN = 'eyJhbGciOiJFUzI1NiJ9.test.payload';
const CLIENT_ID = 'test-client-id';

function validPayload() {
  return {
    sub: 'ronin:0xABCDEF1234567890ABCDEF1234567890ABCDEF12',
    iss: 'https://id.skymavis.com',
    aud: CLIENT_ID,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
  };
}

describe('WaypointValidator', () => {
  let validator: WaypointValidator;

  beforeEach(() => {
    vi.clearAllMocks();
    validator = new WaypointValidator(CLIENT_ID);
  });

  it('validates a correct JWT and returns payload', async () => {
    mockJwtVerify.mockResolvedValue({ payload: validPayload() });

    const result = await validator.verify(VALID_TOKEN);

    expect(result.sub).toBe('ronin:0xABCDEF1234567890ABCDEF1234567890ABCDEF12');
    expect(mockJwtVerify).toHaveBeenCalledWith(
      VALID_TOKEN,
      expect.anything(),
      expect.objectContaining({
        issuer: 'https://id.skymavis.com',
        audience: CLIENT_ID,
      }),
    );
  });

  it('rejects JWT with invalid issuer', async () => {
    const _badIssuerPayload = { ...validPayload(), iss: 'https://evil.com' };
    mockJwtVerify.mockRejectedValue(new Error('jwt issuer invalid'));

    await expect(validator.verify(VALID_TOKEN)).rejects.toThrow('jwt issuer invalid');
  });

  it('rejects JWT with invalid audience', async () => {
    const _badAudPayload = { ...validPayload(), aud: 'wrong-client' };
    mockJwtVerify.mockRejectedValue(new Error('jwt audience invalid'));

    await expect(validator.verify(VALID_TOKEN)).rejects.toThrow('jwt audience invalid');
  });

  it('rejects JWT without sub claim', async () => {
    const noSubPayload = { ...validPayload(), sub: undefined };
    mockJwtVerify.mockResolvedValue({ payload: noSubPayload });

    await expect(validator.verify(VALID_TOKEN)).rejects.toThrow('Waypoint JWT missing sub claim');
  });

  it('handles key rotation error specifically', async () => {
    mockJwtVerify.mockRejectedValue(new Error('no applicable key found'));

    await expect(validator.verify(VALID_TOKEN)).rejects.toThrow(
      'JWKS key mismatch — possible key rotation or forged token',
    );
  });
});
