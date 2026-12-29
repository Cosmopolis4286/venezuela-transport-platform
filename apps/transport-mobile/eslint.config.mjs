import { defineConfig } from 'eslint/config';
import expoConfig from 'eslint-config-expo/flat.js';
import { ignores, prettier, sharedRules } from '@vtp/eslint-config/base';

export default defineConfig([
  expoConfig,
  ignores,
  ...sharedRules,
  prettier,
  {
    // Text comes from the kit: it caps the font scaling of the phone's settings (ADR-379).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/ui/text.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: ['Text'],
              message: "Import Text from '@vtp/mobile-core' (it caps the font scale).",
            },
          ],
        },
      ],
    },
  },
  { ignores: ['dist/*', '.expo/*', 'metro.config.js'] },
]);
