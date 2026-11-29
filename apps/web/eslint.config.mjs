import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Pages load their data in effects on purpose (no data-fetching library),
      // and subscriptions report state from callbacks; this rule flags both.
      'react-hooks/set-state-in-effect': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  { ignores: ['.next/**', 'public/sw.js', 'next-env.d.ts'] },
];

export default config;
