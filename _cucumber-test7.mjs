import { CucumberExpression, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';

const registry = new ParameterTypeRegistry();

// Test 1: simple regex inside pattern (no escaped braces)
const patterns = [
  // Just a simple word pattern - works
  { pattern: 'hello "([^"]+)" world', test: 'hello "foo" world', desc: 'simple quoted' },
  // Word parameter pattern - works
  { pattern: 'hello "{word}" world', test: 'hello "foo" world', desc: 'word param' },
  // Regex inside parens - should this work?
  { pattern: 'hello "([^"]+)"', test: 'hello "foo"', desc: 'regex parens' },
];

for (const { pattern, test, desc } of patterns) {
  try {
    const expr = new CucumberExpression(pattern, registry);
    const match = expr.match(test);
    console.log(`${desc}: ${match ? 'MATCH' : 'NO'} (${pattern})`);
    if (match) {
      console.log(
        '  groups:',
        match.groups().map((g) => g.toString()),
      );
    }
  } catch (e) {
    console.log(`${desc}: ERROR - ${e.message.split('\\n')[0]}`);
  }
}
