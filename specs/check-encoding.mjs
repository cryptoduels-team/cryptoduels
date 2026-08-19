import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const featureFile = path.join(__dirname, 'features', 'authentication', 'auth-balance.feature');
const rawBytes = fs.readFileSync(featureFile);

console.log('Feature file encoding analysis:');
console.log('  Total bytes:', rawBytes.length);

// Find all non-ASCII byte positions and their context
const nonAscii = [];
for (let i = 0; i < rawBytes.length; i++) {
  if (rawBytes[i] > 127) {
    nonAscii.push({ pos: i, byte: rawBytes[i] });
  }
}

console.log('  Non-ASCII bytes:', nonAscii.length);

// Look for double-encoded UTF-8 patterns (C3 followed by another byte)
const doubleEncodings = {};
for (let i = 0; i < nonAscii.length - 1; i++) {
  const b1 = nonAscii[i].byte;
  const b2 = nonAscii[i + 1].byte;
  const key = `0x${b1.toString(16)} 0x${b2.toString(16)}`;
  doubleEncodings[key] = (doubleEncodings[key] || 0) + 1;
}

console.log('  Double-encoded UTF-8 byte pairs:');
Object.entries(doubleEncodings)
  .sort((a, b) => b[1] - a[1])
  .forEach(([pair, count]) => {
    console.log(`    ${pair} => ${count} occurrences`);
  });

// Read as UTF-8 and show unique non-ASCII chars found
const content = fs.readFileSync(featureFile, 'utf8');
const uniqueChars = new Set();
for (const ch of content) {
  if (ch.charCodeAt(0) > 127) {
    uniqueChars.add(ch);
  }
}

console.log('  Unique non-ASCII characters in file:');
uniqueChars.forEach((ch) => {
  console.log(`    U+${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')} (${ch})`);
});

// Show actual problematic lines
const lines = content.split('\n');
for (let i = 15; i < 27; i++) {
  console.log(`  L${i + 1}: ${lines[i]}`);
}
