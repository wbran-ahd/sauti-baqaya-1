import js from '@eslint/js';
import globals from 'globals';
import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

// TypeScript sources are checked by `tsc --noEmit` only: typescript-eslint's
// parser needs the JavaScript compiler API, which the native TypeScript 7
// package no longer ships (it exports just `version` plus a `tsc` binary).
export default [
  {
    ignores: [
      'dist/**',
      'dev-dist/**',
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'freebuff-sites-build/**',
      '**/*.ts',
      '**/*.tsx'
    ]
  },
  js.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node
    }
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
