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
  {
    // Codela's OpenCode plugin is a third-party file that Codela rewrites on
    // update, so its three quirks are absorbed here instead of by editing it:
    // it runs in Node (URL/process/timers), it strips CLAUDE_PROJECT_DIR and
    // GEMINI_PROJECT_DIR through a rest-sibling destructure, and it swallows
    // every error in `catch {}` on purpose so a broken check cannot fail a
    // session.
    files: ['**/.opencode/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node
    },
    rules: {
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }]
    }
  },
  firebaseRulesPlugin.configs['flat/recommended']
];
