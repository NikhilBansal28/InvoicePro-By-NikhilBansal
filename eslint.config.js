import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'test-results/', 'playwright-report/', 'coverage/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'no-restricted-properties': ['error',
        { property: 'innerHTML', message: 'Build DOM with h() so user text cannot inject markup.' },
        { property: 'outerHTML', message: 'Build DOM with h() so user text cannot inject markup.' }],
    },
  },
  // The domain and data layers are pure: no browser globals allowed, so they run under Node in the tests.
  { files: ['src/domain/**', 'src/data/**'], languageOptions: { globals: { structuredClone: 'readonly', Intl: 'readonly' } } },
  { files: ['src/ui/**'], languageOptions: { globals: globals.browser } },
  { files: ['tests/**', 'e2e/**', 'tools/**', '*.config.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
