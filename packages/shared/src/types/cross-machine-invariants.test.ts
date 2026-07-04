import { describe, expect, it } from 'vitest'
import {
  CROSS_MACHINE_INVARIANTS,
  validateAll,
  validateInvariant,
} from './cross-machine-invariants.js'
import type { DuelStatus } from './duel.js'
import type { PlayerSessionState } from './player-session-machine.js'
import type { VrfRequestState } from './vrf-request-machine.js'
import type { OperatorTxState } from './operator-transaction-machine.js'

/** Shorthand imports with type safety. */
const PS = (() => {
  const m = new Map<string, PlayerSessionState>([
    ['ANONYMOUS', 'ANONYMOUS'],
    ['AUTHED', 'AUTHED'],
    ['IN_QUEUE', 'IN_QUEUE'],
    ['IN_DUEL', 'IN_DUEL'],
    ['IDLE', 'IDLE'],
    ['DISCONNECTED', 'DISCONNECTED'],
  ])
  return { get: (k: string) => m.get(k)! }
})()

const VR = (() => {
  const m = new Map<string, VrfRequestState>([
    ['REQUESTED', 'REQUESTED'],
    ['PENDING_CALLBACK', 'PENDING_CALLBACK'],
    ['FULFILLED', 'FULFILLED'],
    ['TIMED_OUT', 'TIMED_OUT'],
  ])
  return { get: (k: string) => m.get(k)! }
})()

const OT = (() => {
  const m = new Map<string, OperatorTxState>([
    ['PENDING_NONCE', 'PENDING_NONCE'],
    ['SIGNED', 'SIGNED'],
    ['BROADCAST', 'BROADCAST'],
    ['MINING', 'MINING'],
    ['CONFIRMED', 'CONFIRMED'],
    ['FAILED', 'FAILED'],
  ])
  return { get: (k: string) => m.get(k)! }
})()

describe('CROSS_MACHINE_INVARIANTS', () => {
  it('has 6 invariants', () => {
    expect(CROSS_MACHINE_INVARIANTS).toHaveLength(6)
  })

  it('array is frozen (immutable)', () => {
    expect(Object.isFrozen(CROSS_MACHINE_INVARIANTS)).toBe(true)
  })

  it('all invariants have name and description', () => {
    for (const inv of CROSS_MACHINE_INVARIANTS) {
      expect(inv.name).toMatch(/^[A-Z_]+$/)
      expect(inv.description.length).toBeGreaterThan(10)
      expect(typeof inv.check).toBe('function')
    }
  })
})

describe('IN_DUEL_IMPLIES_ON_CHAIN_IN_DUEL', () => {
  const inv = CROSS_MACHINE_INVARIANTS[0]

  it('IN_DUEL + on-chain true → passes', () => {
    expect(inv.check('IN_DUEL', true)).toBe(true)
  })

  it('IN_DUEL + on-chain false → violates', () => {
    expect(inv.check('IN_DUEL', false)).toBe(
      'IN_DUEL but inDuel is false on-chain',
    )
  })

  it('IDLE + on-chain false → passes', () => {
    expect(inv.check('IDLE', false)).toBe(true)
  })
})

describe('VRF_PENDING_IMPLIES_VRF_REQUEST_ACTIVE', () => {
  const inv = CROSS_MACHINE_INVARIANTS[1]

  it('ACTIVE + REQUESTED → passes', () => {
    expect(inv.check(1, VR.get('REQUESTED'))).toBe(true)
  })

  it('ACTIVE + PENDING_CALLBACK → passes', () => {
    expect(inv.check(1, VR.get('PENDING_CALLBACK'))).toBe(true)
  })

  it('ACTIVE + FULFILLED → violates', () => {
    expect(inv.check(1, VR.get('FULFILLED'))).toBe(
      'ACTIVE duel but VRF request is not active',
    )
  })

  it('RESOLVED + FULFILLED → passes', () => {
    expect(inv.check(2, VR.get('FULFILLED'))).toBe(true)
  })
})

describe('ACTIVE_IMPLIES_OPERATOR_TX_CONFIRMED', () => {
  const inv = CROSS_MACHINE_INVARIANTS[2]

  it('ACTIVE + CONFIRMED → passes', () => {
    expect(inv.check(1, OT.get('CONFIRMED'))).toBe(true)
  })

  it('ACTIVE + MINING → violates', () => {
    expect(inv.check(1, OT.get('MINING'))).toBe(
      'ACTIVE duel but operator tx is not confirmed',
    )
  })

  it('PENDING + FAILED → passes', () => {
    expect(inv.check(0, OT.get('FAILED'))).toBe(true)
  })
})

describe('DEPOSITING_IMPLIES_APPROVE_CONFIRMED', () => {
  const inv = CROSS_MACHINE_INVARIANTS[3]

  it('DEPOSITING + approveConfirmed=true → passes', () => {
    expect(inv.check('DEPOSITING', true)).toBe(true)
  })

  it('DEPOSITING + approveConfirmed=false → violates', () => {
    expect(inv.check('DEPOSITING', false)).toBe(
      'DEPOSITING without APPROVE_CONFIRMED',
    )
  })

  it('CONNECTED + approveConfirmed=false → passes', () => {
    expect(inv.check('CONNECTED', false)).toBe(true)
  })
})

describe('RESOLVED_IMPLIES_DUEL_RESOLVED_EVENT', () => {
  const inv = CROSS_MACHINE_INVARIANTS[4]

  it('RESOLVED + eventEmitted=true → passes', () => {
    expect(inv.check(2, true)).toBe(true)
  })

  it('RESOLVED + eventEmitted=false → violates', () => {
    expect(inv.check(2, false)).toBe(
      'RESOLVED duel but DuelResolved event not emitted',
    )
  })

  it('ACTIVE + eventEmitted=false → passes', () => {
    expect(inv.check(1, false)).toBe(true)
  })
})

describe('FINANCIAL_BALANCE_INVARIANT', () => {
  const inv = CROSS_MACHINE_INVARIANTS[5]

  it('balanced → passes', () => {
    expect(inv.check(100n, 50n, 150n)).toBe(true)
  })

  it('unbalanced → violates', () => {
    const result = inv.check(100n, 50n, 140n)
    expect(typeof result).toBe('string')
    expect(result).toContain('Balance mismatch')
  })
})

describe('validateInvariant', () => {
  it('returns true when invariant holds', () => {
    expect(
      validateInvariant(CROSS_MACHINE_INVARIANTS[0], 'IDLE', false),
    ).toBe(true)
  })

  it('returns error message when invariant violates', () => {
    const inv = CROSS_MACHINE_INVARIANTS[0]
    const result = (inv.check as (a: string, b: boolean) => boolean | string)(
      'IN_DUEL',
      false,
    )
    expect(typeof result).toBe('string')
    expect(result).toContain('IN_DUEL')
  })
})

describe('validateAll', () => {
  it('returns empty array when all invariants pass', () => {
    const violations = validateAll([
      {
        invariant: CROSS_MACHINE_INVARIANTS[0],
        args: ['IDLE', false] as unknown[],
      },
      {
        invariant: CROSS_MACHINE_INVARIANTS[5],
        args: [100n, 50n, 150n] as unknown[],
      },
    ])
    expect(violations).toEqual([])
  })

  it('returns array of violation messages', () => {
    const violations = validateAll([
      {
        invariant: CROSS_MACHINE_INVARIANTS[0],
        args: ['IN_DUEL', false] as unknown[],
      },
      {
        invariant: CROSS_MACHINE_INVARIANTS[5],
        args: [100n, 50n, 100n] as unknown[],
      },
    ])
    expect(violations.length).toBe(2)
    expect(violations[0]).toContain('IN_DUEL')
    expect(violations[1]).toContain('Balance mismatch')
  })
})
