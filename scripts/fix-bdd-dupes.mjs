import fs from 'node:fs';

function removeBlock(filePath, pattern, keepContext = 0) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  let foundIndex = -1;

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(pattern)) {
      foundIndex = i;
      break;
    }
  }

  if (foundIndex === -1) {
    console.log(`[SKIP] ${filePath}: pattern not found`);
    return;
  }

  // Find the start of the block (looking back for /** or When( or Given( or Then()
  let blockStart = foundIndex;
  for (let i = foundIndex - 1; i >= Math.max(0, foundIndex - keepContext - 10); i--) {
    if (
      lines[i].includes('/**') ||
      lines[i].includes('When(') ||
      lines[i].includes('Given(') ||
      lines[i].includes('Then(') ||
      lines[i].includes('// DUPE')
    ) {
      blockStart = i;
      break;
    }
    // Don't skip comments that aren't DUPE markers
    if (lines[i].includes('DUPE') && lines[i].includes('//')) {
      blockStart = i;
      break;
    }
  }

  // Find the end of the block (look for );  that closes the When/Given/Then)
  let blockEnd = foundIndex + 1;
  for (let i = foundIndex + 1; i < Math.min(lines.length, foundIndex + 30); i++) {
    if (lines[i].includes(');') || lines[i].includes('),')) {
      // Check if this is the closing of the block
      if (i > blockStart + 1) {
        blockEnd = i;
        break;
      }
    }
  }

  // Also check for additional patterns at the same area
  const removedLines = [];
  for (let i = blockStart; i <= blockEnd; i++) {
    removedLines.push(i + 1);
  }

  lines.splice(
    blockStart,
    blockEnd - blockStart + 1,
    '// DUPE removed (ambiguous step definition)',
  );
  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');

  console.log(
    `[FIX] ${filePath}: removed DUPE at lines ${removedLines[0]}-${removedLines[removedLines.length - 1]}`,
  );
  console.log(`     Pattern: ${content.split(/\r?\n/)[foundIndex].substring(0, 80)}`);
}

// ==================== FIX ALL DUPLICATES ====================

// 1. auth-deposit.then.ts - line 477 generic DUPE of :83
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-deposit.then.ts',
  'el USDC balance exterior (?:del jugador )?es',
);

// 2. auth-withdraw.given.ts - line 152 DUPE of auth-deposit.given.ts:123
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-withdraw.given.ts',
  'con USDC balance = (\\d+)$',
);

// 3. auth-then.ts - line 198 DUPE of auth-deposit.then.ts:434
removeBlock('Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-then.ts', 'no hay trunc');

// 4. auth-sessions.steps.ts - line 784 DUPE of :93
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-sessions.steps.ts',
  'autenticado con JWT v2',
);

// 5. auth-sessions.steps.ts - line 812 DUPE of :114
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-sessions.steps.ts',
  'sesión activa TTL (\\d+) min',
);

// 6. auth-sessions.steps.ts - line 827 DUPE of :133
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-sessions.steps.ts',
  'con última actividad hace (\\d+) min',
);

// 7. auth-sessions.steps.ts - line 753 DUPE of auth-then.ts:282
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-sessions.steps.ts',
  'con sesión activa "([^"]+)" en',
);

// 8. auth-sessions.steps.ts - line 800 DUPE of :233
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-sessions.steps.ts',
  'válido emitido "([^"]+)" con jti "([^"]+)"$',
);

// 9. auth-siwe-more.steps.ts - line 980 DUPE of :623
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-siwe-more.steps.ts',
  'el worker rechaza \\{ errorCode: "([^"]*)" \\}$',
);

// 10. auth-siwe-more.steps.ts - line 858 DUPE of :812 (UTF-8 variant)
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-siwe-more.steps.ts',
  'inicia sesi\\u00f3n con email a trav\\u00e9s del flujo Waypoint',
);

// 11. auth-siwe-more.steps.ts - line 867 DUPE of :823 (with \\s*$ variant)
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-siwe-more.steps.ts',
  'el payload contiene \\{ sub: "([^"]*)", walletAddress: "([^"]*)" \\}\\s*\\$',
);

// 12. auth-siwe-more.steps.ts - line 1022 DUPE of :688
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-siwe-more.steps.ts',
  'se registra \\{ event: "([^"]+)", action: "([^"]+)" \\}$',
);

// 13. auth-balance.steps.ts - line 909 DUPE of auth-withdraw.then.ts:247
removeBlock(
  'Y:\\cryptoduels\\specs\\step-definitions\\auth\\auth-balance.steps.ts',
  'se notifica \\{ type: "([^"]*)", balance: (\\d+(?:\\.\\d+)?) \\} por WS$',
);

console.log('\n=== Done ===');
