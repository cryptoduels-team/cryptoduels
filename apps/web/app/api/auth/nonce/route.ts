import { NextResponse } from 'next/server';
import { generateSiweNonce } from 'viem/siwe';

export async function GET(): Promise<Response> {
  const nonce = generateSiweNonce();

  return NextResponse.json({ nonce });
}
