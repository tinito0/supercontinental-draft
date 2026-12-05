// ESLint: catches what has broken in production before (a variable that no longer exists in that scope — "save is
// not defined" in Dec 2026 — and hooks called conditionally). `npm run lint` fails only on errors; the warnings are a
// backlog to clean up over time.
import js from '@eslint/js';
import globals from 'globals';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  {
    ignores: [
      'dist/**', 'node_modules/**', 'vendor/**', 'graphify-out/**', 'coverage/**', '.harness/**', '.claude/**',
      'public/**', 'qa-overhaul/**', 'legacy-hosting/**', 'pes-collector/**', 'anti-slop/**', 'scripts/Untitled-1.py',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx,mjs,cjs}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node, ...globals.serviceworker },
    },
    plugins: { react, 'react-hooks': reactHooks },
    settings: { react: { version: 'detect' } },
    rules: {
      'react/jsx-uses-vars': 'error',
      'react/jsx-uses-react': 'error',
      'react/jsx-no-undef': 'error',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'no-unused-vars': ['warn', { args: 'none', ignoreRestSiblings: true, caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'no-empty': ['warn', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['tests/**', '**/*.test.{js,jsx}'],
    languageOptions: { globals: { ...globals.vitest } },
    // Tests call hooks through small runners on purpose.
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // Edge Functions run on Deno.
    files: ['supabase/functions/**'],
    languageOptions: { globals: { Deno: 'readonly' } },
  },
];
