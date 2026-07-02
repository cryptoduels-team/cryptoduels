import { z } from 'zod'

const USDC_BOUNDARY = /^\d+(\.\d{1,6})?$/

export const UsdcAmountSchema = z
  .string()
  .regex(USDC_BOUNDARY, 'must be a USDC decimal string (max 6 decimals)')
  .transform((val) => {
    const [whole = '0', frac = ''] = val.split('.')
    const padded = frac.padEnd(6, '0')
    return BigInt(`${whole}${padded}`)
  })

export type UsdcAmount = z.infer<typeof UsdcAmountSchema>