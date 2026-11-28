import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

// Globals that menu-map source must not use, directly or through globalThis
// (Req 12.3, 12.4).
const impureGlobals = [
  'crypto',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'process',
  'console',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
];

const pureMessage = 'menu-map is pure: take time and randomness from arguments, and do no I/O (Req 12).';

export default defineConfig([
  // Spikes are throwaway and never linted (Req 15.7). Build output isn't source.
  globalIgnores(['spikes/**', '**/node_modules/**', '**/dist/**']),
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tseslint.parser,
    },
  },
  {
    // Purity (Req 12.3, 12.4, 12.6). `new Date(t)` with an argument matches none of these.
    files: ['packages/menu-map/src/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: pureMessage },
        { object: 'performance', property: 'now', message: pureMessage },
        { object: 'Math', property: 'random', message: pureMessage },
        ...impureGlobals.map((property) => ({ object: 'globalThis', property, message: pureMessage })),
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: `new Date() reads the clock. ${pureMessage}`,
        },
        {
          selector: "CallExpression[callee.name='Date']",
          message: `Date() reads the clock. ${pureMessage}`,
        },
      ],
      // The plain list form leaves checkGlobalObject off, so globalThis.<name>
      // is reported once, by no-restricted-properties above.
      'no-restricted-globals': ['error', ...impureGlobals.map((name) => ({ name, message: pureMessage }))],
    },
  },
  {
    // Every property runs the shared number of cases through checkProperty (Req 13.11).
    files: ['packages/menu-map/test/**/*.property.test.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "Property[key.name='numRuns']",
          message: 'Properties use the shared NUM_RUNS setting; do not set numRuns (Req 13.11).',
        },
        ...['assert', 'check'].map((name) => ({
          selector: `CallExpression[callee.object.name='fc'][callee.property.name='${name}']`,
          message: `Call checkProperty from test/support/check.ts, not fc.${name} (Req 13.10, 13.11).`,
        })),
      ],
    },
  },
]);
