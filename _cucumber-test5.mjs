import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';

const registry = new ParameterTypeRegistry();

// In Cucumber Expression, \{ means literal {
// So the pattern \{ matches a literal { in the step text
const pattern = 'la cach\u00e9 Redis almacena \\{ key: "([^"]+)", value: (.+)n \\}';
console.log('Pattern (raw):', pattern);

// The step text from the feature file has LITERAL curly braces, not escaped ones
const matchStr1 = 'la cach\u00e9 Redis almacena { key: "balance:player-42", value: 42_500_000n }';
console.log('Match string (raw):', matchStr1);

try {
  const expr = new CucumberExpression(pattern, registry);
  const match = expr.match(matchStr1);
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
