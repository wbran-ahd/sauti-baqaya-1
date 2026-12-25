import js from '@eslint/js';
import globals from 'globals';
import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

// TypeScript sources are deliberately not linted (see the '**/*.ts' ignores
// below). typescript-eslint@8 declares `typescript >=4.8.4 <6.1.0` as a peer,
// and this repo pins the native TypeScript 7 build, which exports only
// `version` and a `tsc` binary — there is no JavaScript compiler API for the
// parser to load, so `npm i -D typescript-eslint` fails with ERESOLVE and would
// still fail at parse time if the peer range were bypassed.
// Types are covered instead by `tsc --noEmit` under `"strict": true`
// (tsconfig.json), which `npm run lint` runs first.
// Revisit: if the project ever returns to the JavaScript compiler
// (typescript <6.1), add typescript-eslint and delete the '**/*.ts' and
// '**/*.tsx' entries from the ignores list below.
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
