import fs from 'fs';

// Map feature file Gherkin lines to actual step text
const feature = fs.readFileSync('./specs/features/authentication/auth-balance.feature', 'utf8');
const featureLines = feature.split(/\r?\n/);
const gherkinSteps = {};
featureLines.forEach((line, idx) => {
  const trimmed = line.trim();
  if (/^(Given|When|Then|And)\s/.test(trimmed)) {
    const keyword = trimmed.split(/\s/)[0];
    const text = trimmed.replace(/^(Given|When|Then|And)\s+/, '');
    gherkinSteps[idx + 1] = { keyword, text };
  }
});

// Define: all auth step def files and extract patterns
const stepFiles = [
  'specs/step-definitions/auth/auth-balance-then.ts',
  'specs/step-definitions/auth/auth-balance-when.ts',
  'specs/step-definitions/auth/auth-deposit-then.ts',
  'specs/step-definitions/auth/auth-deposit-when.ts',
  'specs/step-definitions/auth/auth-then.ts',
  'specs/step-definitions/auth/auth-when.ts',
  'specs/step-definitions/auth/auth-withdraw-then.ts',
  'specs/step-definitions/auth/auth-withdraw-when.ts',
];

const defPatterns = [];
stepFiles.forEach((f) => {
  const content = fs.readFileSync('./' + f, 'utf8');
  const lines = content.split(/\r?\n/);
  lines.forEach((line, idx) => {
    // Match step-definition patterns: /regex pattern$/
    const patternMatch = line.match(/\/((?:[^/]|\\\/)*)\/\s*(?:,\|)/);
    if (patternMatch) {
      defPatterns.push({ pattern: patternMatch[1], file: f.split('/').pop(), line: idx + 1 });
    }
  });
});

console.log('Step definition patterns found:', defPatterns.length);
console.log('');

// Now check which undefined steps match any definition pattern
const undefinedLines = [16, 22, 23, 46, 57, 62, 70, 76, 78, 83, 85];
console.log('=== UNDEFINED STEPS: do they match any step def pattern?');
undefinedLines.forEach((l) => {
  const step = gherkinSteps[l];
  if (!step) {
    console.log(`L${l}: (no step found)`);
    return;
  }

  const text = step.text;
  const matchingPatterns = defPatterns.filter((p) => {
    try {
      // Convert the captured pattern (which uses raw regex) to a working regex
      // The file has encoding issues - need to handle both clean and corrupted chars
      const cleanPattern = p.pattern
        .replace(/Ǹ/g, 'é')
        .replace(/Ǡ/g, 'ú')
        .replace(/ǧ/g, 'ñ')
        .replace(/ǭ/g, 'ó')
        .replace(/Ǣ/g, 'ó')
        .replace(/pǧblico/g, 'público')
        .replace(/Est[']/g, 'Está')
        .replace(/est[']/g, 'está')
        .replace(/cancel[']/g, 'canceló')
        .replace(/cancel[o]/g, 'canceló')
        .replace(/est[a']/g, 'está')
        .replace(/dependía/g, 'deposita')
        .replace(/dependé/g, 'deposita')
        .replace(/env[aó]/g, 'envía')
        .replace(/envía/g, 'envía')
        .replace(/dep[óos]/g, 'depósito');
      const regex = new RegExp('^\\s*' + cleanPattern.replace(/\$/g, '\\$'), 'i');
      return regex.test(text);
    } catch (e) {
      return false;
    }
  });

  if (matchingPatterns.length === 0) {
    console.log(`L${l}: ${step.keyword} "${text.substring(0, 60)}" -> NO MATCH`);
  } else {
    matchingPatterns.forEach((mp) => {
      console.log(
        `L${l}: ${step.keyword} "${text.substring(0, 60)}" -> MATCH ${mp.file} L${mp.line}: /${mp.pattern.substring(0, 50)}/`,
      );
    });
  }
});
