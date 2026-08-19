import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';

const registry = new ParameterTypeRegistry();

// Test: CJK + literal braces
const pattern = 'la cach\u00e9 Redis almacena \\{ key: "([^"]+)", value: (.+)n \\}';
console.log('Pattern:', pattern);
try {
  const expr = new CucumberExpression(pattern, registry);
  // The match string must ALSO have escaped curly braces
  const matchStr =
    'la cach\u00e9 Redis almacena \\{ key: "balance:player-42", value: 42_500_000n \\}';
  console.log('Match string:', matchStr);
  const match = expr.match(matchStr);
  console.log('Match result:', match ? 'YES' : 'NO');
  if (match) {
    console.log(
      'Groups:',
      match.groups().map((g) => g.toString()),
    );
  }
} catch (e) {
  console.log('Error:', e.message);
}
