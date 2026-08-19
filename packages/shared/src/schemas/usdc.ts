/**
 * USDC amount schema for input validation and BigInt conversion.
 *
 * USDC uses 6 decimal places (CCIP Bridged Ronin USDC). At the boundary
 * (WS message, API input), amounts arrive as decimal strings like "10.50"
 * (meaning 10.5 USDC = 10,500,000 raw units).
 *
 * This schema validates the string format then transforms to BigInt so
 * downstream logic never touches float arithmetic.
 *
 * USDC_DECIMALS = 6
 * Regex: 1+ digits, optionally followed by . and 1-6 more digits.
 */
import { z } from 'zod';

const USDC_BOUNDARY = /^\d+(\.\d{1,6})?$/;

export const UsdcAmountSchema = z
  .string()
  .regex(USDC_BOUNDARY, 'must be a USDC decimal string (max 6 decimals)')
  .transform((val) => {
    const [whole = '0', frac = ''] = val.split('.');
    const padded = frac.padEnd(6, '0');
    return BigInt(`${whole}${padded}`);
  });

export type UsdcAmount = z.infer<typeof UsdcAmountSchema>;
