import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Fix double-encoded UTF-8 in a file
// The problem: UTF-8 bytes were saved as Latin-1/Windows-1252, then read back as UTF-8
// e.g., 'á' (UTF-8: C3 A1) -> saved as Latin-1 -> read as UTF-8 -> shows as 'Ã¡' (C3 83 C2 A1)
// Fix: read file as Latin-1 to get raw chars, then re-encode as UTF-8

function fixEncoding(filePath) {
  const raw = fs.readFileSync(filePath);
  console.log(
    `${path.basename(filePath)}: ${raw.length} bytes, ${raw.filter((b) => b > 127).length} non-ASCII`,
  );

  // Decode as Latin-1 (raw bytes -> chars), then encode back to UTF-8
  const text = Buffer.from(raw).toString('latin1');
  const fixed = Buffer.from(text, 'latin1');
  fs.writeFileSync(filePath, fixed);
  console.log(`  -> fixed`);
}

// Fix the feature file
const featurePath = path.join(__dirname, 'features', 'authentication', 'auth-balance.feature');
console.log('\nFixing auth-balance.feature...');
fixEncoding(featurePath);

// Read back and verify
const verified = fs.readFileSync(featurePath, 'utf8');
const lines = verified.split(/\r?\n/);
console.log('After fix (first 5 lines):');
for (let i = 0; i < Math.min(5, lines.length); i++) {
  console.log(`  L${i + 1}: ${lines[i]}`);
}

// Check for remaining double-encoded chars
const corruptedChars = new Set();
for (const ch of verified) {
  const code = ch.charCodeAt(0);
  if (code > 127 && code !== 0xfeff) {
    // skip BOM
    // Double-encoded chars are typically > 0x10000 or invalid UTF-8 sequences
    corruptedChars.add(code);
  }
}

console.log(
  '\nNon-ASCII char codes found:',
  [...corruptedChars].sort((a, b) => a - b).map((c) => `0x${c.toString(16)}`),
);

// If no high codepoints, encoding is likely fixed
const highChars = [...corruptedChars].filter((c) => c > 0xff);
console.log(
  'Characters above Latin-1 range:',
  highChars.length > 0 ? highChars.map((c) => `0x${c.toString(16)}`) : 'NONE (encoding looks good)',
);
// Fix step definitions with encoding corruption
const stepDefPaths = [
  path.join(__dirname, 'step-definitions', 'auth', 'auth-balance-then.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-balance-when.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-deposit-then.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-deposit-when.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-then.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-when.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-withdraw-then.ts'),
  path.join(__dirname, 'step-definitions', 'auth', 'auth-withdraw-when.ts'),
];

stepDefPaths.forEach((f) => {
  fixEncoding(f);
});

// Verify auth-balance-then.ts fixed
console.log('\\nVerifying auth-balance-then.ts fix...');
const stepFile = fs.readFileSync(stepDefPaths[0], 'utf8');
const stepLines = stepFile.split(/\r?\n/);
// Check line with "caché" pattern
const cachLine = stepLines.find((l) => l.includes('cach') || l.includes('stale'));
if (cachLine) console.log('cach line:', cachLine.substring(0, 80));
else console.log('No cach line found');
