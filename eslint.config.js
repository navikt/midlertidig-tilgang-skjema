import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const prohibitedApiNames = ['console', 'fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage'];
const restrictedProperties = ['console', 'fetch', 'XMLHttpRequest', 'localStorage', 'sessionStorage'].flatMap(
  (property) =>
    ['window', 'globalThis'].map((object) => ({
      object,
      property,
      message: `${object}.${property} is not allowed in the library source.`,
    })),
);

export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'test-results/**', 'playwright-report/**', '.vite/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...prohibitedApiNames.map((name) => ({
          name,
          message: `${name} is not allowed in the library source.`,
        })),
      ],
      'no-restricted-properties': ['error', ...restrictedProperties],
    },
  },
);
