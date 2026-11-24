import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  // Spikes are throwaway and never linted (Req 15.7).
  globalIgnores(['spikes/**', '**/node_modules/**']),
  {
    files: ['**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
    },
  },
]);
