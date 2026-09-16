import nextVitals from 'eslint-config-next/core-web-vitals';

const eslintConfig = [
  ...nextVitals,
  {
    ignores: [
      '.next/**',
      'out/**',
      'build/**',
      'coverage/**',
      'next-env.d.ts',
      'public/**',
      '.stryker-tmp/**',
      'node_modules/**',
      // Playwright writes these on every e2e run; they are already gitignored, but
      // without these entries `eslint .` lints the generated report JS and fails.
      'playwright-report/**',
      'test-results/**',
    ],
  },
];

export default eslintConfig;
