import { decodeEventLog, encodeAbiParameters, encodeEventTopics } from 'viem';
import { vaultAbi } from '../apps/worker/src/operator/abi.js';

const evt = vaultAbi.find((e) => e.type === 'event' && e.name === 'DuelResolved');
console.log('Event found:', evt !== undefined);
if (evt) {
  for (const input of evt.inputs) {
    console.log('  input:', JSON.stringify(input));
  }
}

const args: Record<string, unknown> = {
  duelId: 1n,
  winner: '0x1111111111111111111111111111111111111111',
  seed: 42n,
  gameType: 0,
  prize: 2000000n,
  fee: 10000n,
};

try {
  const topics = encodeEventTopics({ abi: vaultAbi, eventName: 'DuelResolved', args });
  console.log('Topics count:', topics.length);
  topics.forEach((t, i) => console.log('  topic[' + i + '] ' + t));
} catch (e: unknown) {
  if (e instanceof Error) console.log('encode error:', e.message);
  else console.log('encode error:', String(e));
}

// Try decode
const topics = encodeEventTopics({ abi: vaultAbi, eventName: 'DuelResolved', args }) as string[];
const indexedInputs = (
  evt as { inputs: { indexed?: boolean; name: string; type: string }[] }
).inputs.filter((i) => i.indexed);
console.log('Indexed inputs count:', indexedInputs.length);
console.log('Topics count:', topics.length);

// Check non-indexed for data encoding
const nonIndexed = (
  evt as { inputs: { indexed?: boolean; name: string; type: string }[] }
).inputs.filter((i) => !i.indexed);
const nonIndexedValues = nonIndexed.map((i) => args[i.name] ?? undefined);
console.log(
  'Non-indexed params:',
  nonIndexed.map((i) => i.name),
);
console.log('Non-indexed values:', nonIndexedValues);
try {
  const data = encodeAbiParameters(
    nonIndexed.map((i) => ({ type: i.type })),
    nonIndexedValues,
  );
  console.log('Data:', data);
} catch (e2: unknown) {
  if (e2 instanceof Error) console.log('data encode error:', e2.message);
}

// Try decodeEventLog
const data = '0x'; // simplified - won't decode properly without data
try {
  const decoded = decodeEventLog({ abi: vaultAbi, data, topics });
  console.log('Decoded eventName:', (decoded as { eventName: string }).eventName);
  console.log(
    'Decoded args:',
    JSON.stringify((decoded as { args: Record<string, unknown> }).args, null, 2),
  );
} catch (e3: unknown) {
  if (e3 instanceof Error) console.log('decode error:', e3.message);
}

// Let me try with full data
const dataFull = encodeAbiParameters(
  nonIndexed.map((i) => ({ type: i.type })),
  nonIndexedValues,
);
console.log('\n--- Full decode ---');
try {
  const decoded2 = decodeEventLog({ abi: vaultAbi, data: dataFull, topics });
  console.log('eventName:', (decoded2 as { eventName: string }).eventName);
  const argsObj = decoded2 as unknown as { args: Record<string, unknown> };
  console.log('args keys:', Object.keys(argsObj.args));
  console.log('args winner:', (argsObj.args as any).winner);
} catch (e3: unknown) {
  if (e3 instanceof Error) console.log('decode error:', e3.message);
}
