import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { QueryClient } from '@tanstack/react-query'
import { invalidateContractRead } from './invalidate-contract-read.js'

vi.mock('wagmi/query', () => ({
  readContractQueryKey: vi.fn(
    (params: { address: string; functionName: string; args?: unknown[] }) => [
      'readContract',
      params.address,
      params.functionName,
      ...(params.args ?? []),
    ],
  ),
}))

const { readContractQueryKey } = await import('wagmi/query')

const mockInvalidate = vi.fn()
const mockQueryClient = {
  invalidateQueries: mockInvalidate,
} as unknown as QueryClient

const VAULT_ADDRESS = '0x1234567890123456789012345678901234567890' as const
const USDC_ADDRESS = '0xabcdefabcdefabcdefabcdefabcdefabcdefabcd' as const

describe('invalidateContractRead', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('invalidates a readContract query with no args', () => {
    invalidateContractRead(mockQueryClient, {
      address: VAULT_ADDRESS,
      functionName: 'escrowBalance',
    })

    expect(readContractQueryKey).toHaveBeenCalledWith({
      address: VAULT_ADDRESS,
      functionName: 'escrowBalance',
    })
    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: [
        'readContract',
        VAULT_ADDRESS,
        'escrowBalance',
      ],
    })
  })

  it('invalidates a readContract query with args', () => {
    const playerAddress = '0xplayer123'
    invalidateContractRead(mockQueryClient, {
      address: VAULT_ADDRESS,
      functionName: 'escrowBalance',
      args: [playerAddress],
    })

    expect(readContractQueryKey).toHaveBeenCalledWith({
      address: VAULT_ADDRESS,
      functionName: 'escrowBalance',
      args: [playerAddress],
    })
    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: [
        'readContract',
        VAULT_ADDRESS,
        'escrowBalance',
        playerAddress,
      ],
    })
  })

  it('invalidates USDC balance query', () => {
    const playerAddress = '0xplayer456'
    invalidateContractRead(mockQueryClient, {
      address: USDC_ADDRESS,
      functionName: 'balanceOf',
      args: [playerAddress],
    })

    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: [
        'readContract',
        USDC_ADDRESS,
        'balanceOf',
        playerAddress,
      ],
    })
  })

  it('invalidates allowance query', () => {
    const playerAddress = '0xplayer789'
    const spenderAddress = VAULT_ADDRESS
    invalidateContractRead(mockQueryClient, {
      address: USDC_ADDRESS,
      functionName: 'allowance',
      args: [playerAddress, spenderAddress],
    })

    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: [
        'readContract',
        USDC_ADDRESS,
        'allowance',
        playerAddress,
        spenderAddress,
      ],
    })
  })

  it('passes exact query key from readContractQueryKey to invalidateQueries', () => {
    invalidateContractRead(mockQueryClient, {
      address: VAULT_ADDRESS,
      functionName: 'totalEscrow',
    })

    const expectedKey = vi.mocked(readContractQueryKey).mock.results[0]?.value
    expect(mockInvalidate).toHaveBeenCalledWith({
      queryKey: expectedKey,
    })
  })
})
