import { describe, expect, it } from 'vitest'
import { AsyncLocalStorage } from 'node:async_hooks'
import { WsLogContext, withWsContext, getWsContext } from './ws-log-context.js'

describe('WsLogContext', () => {
  it('returns context inside run scope', () => {
    const ctx: WsLogContext = { connectionId: 'conn-1', playerId: '0xabc' }

    withWsContext(ctx, () => {
      expect(getWsContext()).toEqual(ctx)
    })
  })

  it('returns undefined outside run scope', () => {
    expect(getWsContext()).toBeUndefined()
  })

  it('propagates context through async operations', async () => {
    const ctx: WsLogContext = { connectionId: 'conn-2', playerId: '0xdef' }

    await withWsContext(ctx, async () => {
      const resolved = await Promise.resolve(getWsContext())
      expect(resolved).toEqual(ctx)
    })
  })

  it('isolates concurrent contexts', async () => {
    const ctx1: WsLogContext = { connectionId: 'c1', playerId: 'p1' }
    const ctx2: WsLogContext = { connectionId: 'c2', playerId: 'p2' }

    const results = await Promise.all([
      withWsContext(ctx1, async () => {
        await new Promise(r => setTimeout(r, 10))
        return getWsContext()
      }),
      withWsContext(ctx2, async () => {
        return getWsContext()
      }),
    ])

    expect(results[0]).toEqual(ctx1)
    expect(results[1]).toEqual(ctx2)
  })

  it('returns partial context when playerId not yet set', () => {
    const ctx: WsLogContext = { connectionId: 'conn-3' }

    withWsContext(ctx, () => {
      expect(getWsContext()).toEqual({ connectionId: 'conn-3' })
    })
  })
})
