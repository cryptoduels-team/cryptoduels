import { describe, expect, it } from 'vitest'
import { DuelStatus } from './duel.js'
import { PlayerSessionState } from './player-session-machine.js'
import { VrfRequestState } from './vrf-request-machine.js'
import {
  CROSS_MACHINE_INVARIANTS,
  PENDING_INVARIANTS,
  assertInvariants,
  checkInvariants,
  type InvariantContext,
} from './cross-machine-invariants.js'

function makeCtx(overrides: Partial<InvariantContext> = {}): InvariantContext {
  return {
    playerSession: PlayerSessionState.AUTHED,
    duelStatus: DuelStatus.PENDING,
    vrfRequest: null,
    inDuelOnChain: false,
    approveConfirmed: false,
    ...overrides,
  }
}

describe('CROSS_MACHINE_INVARIANTS', () => {
  it('has at least 2 active invariants', () => {
    expect(CROSS_MACHINE_INVARIANTS.length).toBeGreaterThanOrEqual(2)
  })

  it('every active invariant has name, description, and check function', () => {
    for (const inv of CROSS_MACHINE_INVARIANTS) {
      expect(inv.name).toBeTruthy()
      expect(inv.description).toBeTruthy()
      expect(typeof inv.check).toBe('function')
    }
  })

  it('has IN_DUEL_implies_onChain_inDuel invariant', () => {
    const found = CROSS_MACHINE_INVARIANTS.find((i) => i.name === 'IN_DUEL_implies_onChain_inDuel')
    expect(found).toBeDefined()
  })

  it('has VRF_PENDING_implies_active_request invariant', () => {
    const found = CROSS_MACHINE_INVARIANTS.find((i) => i.name === 'VRF_PENDING_implies_active_request')
    expect(found).toBeDefined()
  })
})

describe('PENDING_INVARIANTS', () => {
  it('has 3 pending invariants (not yet implementable)', () => {
    expect(PENDING_INVARIANTS.length).toBe(3)
  })

  it('every pending invariant has name, description, and reason', () => {
    for (const inv of PENDING_INVARIANTS) {
      expect(inv.name).toBeTruthy()
      expect(inv.description).toBeTruthy()
      expect(inv.reason).toBeTruthy()
    }
  })

  it('includes accounting_balance as pending', () => {
    const found = PENDING_INVARIANTS.find((i) => i.name === 'accounting_balance')
    expect(found).toBeDefined()
  })
})

describe('IN_DUEL_implies_onChain_inDuel', () => {
  const invariant = CROSS_MACHINE_INVARIANTS.find(
    (i) => i.name === 'IN_DUEL_implies_onChain_inDuel',
  )!

  it('passes when player is IN_DUEL and on-chain inDuel is true', () => {
    expect(invariant.check(makeCtx({ playerSession: PlayerSessionState.IN_DUEL, inDuelOnChain: true }))).toBe(true)
  })

  it('fails when player is IN_DUEL but on-chain inDuel is false', () => {
    expect(invariant.check(makeCtx({ playerSession: PlayerSessionState.IN_DUEL, inDuelOnChain: false }))).toBe(false)
  })

  it('passes when player is NOT IN_DUEL regardless of on-chain state', () => {
    expect(invariant.check(makeCtx({ playerSession: PlayerSessionState.AUTHED, inDuelOnChain: false }))).toBe(true)
    expect(invariant.check(makeCtx({ playerSession: PlayerSessionState.AUTHED, inDuelOnChain: true }))).toBe(true)
  })
})

describe('VRF_PENDING_implies_active_request', () => {
  const invariant = CROSS_MACHINE_INVARIANTS.find(
    (i) => i.name === 'VRF_PENDING_implies_active_request',
  )!

  it('passes when duel is ACTIVE and VRF request is PENDING_CALLBACK', () => {
    expect(
      invariant.check(makeCtx({ duelStatus: DuelStatus.ACTIVE, vrfRequest: VrfRequestState.PENDING_CALLBACK })),
    ).toBe(true)
  })

  it('passes when duel is not ACTIVE', () => {
    expect(
      invariant.check(makeCtx({ duelStatus: DuelStatus.RESOLVED, vrfRequest: null })),
    ).toBe(true)
  })
})

describe('assertInvariants', () => {
  it('does not throw when all invariants pass', () => {
    expect(() => assertInvariants(makeCtx())).not.toThrow()
  })

  it('throws when IN_DUEL invariant is violated', () => {
    expect(() =>
      assertInvariants(makeCtx({ playerSession: PlayerSessionState.IN_DUEL, inDuelOnChain: false })),
    ).toThrow('IN_DUEL_implies_onChain_inDuel')
  })
})

describe('checkInvariants', () => {
  it('returns ok=true when all pass', () => {
    const result = checkInvariants(makeCtx())
    expect(result.ok).toBe(true)
    expect(result.violated).toBeNull()
  })

  it('returns ok=false with violated name when invariant fails', () => {
    const result = checkInvariants(
      makeCtx({ playerSession: PlayerSessionState.IN_DUEL, inDuelOnChain: false }),
    )
    expect(result.ok).toBe(false)
    expect(result.violated).toBe('IN_DUEL_implies_onChain_inDuel')
  })
})
